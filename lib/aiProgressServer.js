import { aiProgressEnabled } from './aiProgress.js';

export const wantsProgress = request => aiProgressEnabled && request.headers.get('X-KS-Progress') === '1';

// Start streaming only when a public status exists. Early errors retain their HTTP status.
export async function withProgress(request, handler) {
  if (!wantsProgress(request)) return handler(request);
  const { promise, resolve, reject } = Promise.withResolvers();
  let channel;
  let closed = false;
  const encoder = new TextEncoder();
  function send(event) {
    if (!closed && !request.signal.aborted) channel.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
  }
  function publish(text) {
    if (channel || request.signal.aborted) return;
    const stream = new ReadableStream({
      start(controller) { channel = controller; },
      cancel() { closed = true; },
    });
    resolve(new Response(stream, { headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    } }));
    send({ type: 'progress', text });
  }
  handler(request, publish).then(async response => {
    if (!channel) return resolve(response);
    send({ type: 'result', status: response.status, body: await response.json() });
    if (!closed) channel.close();
  }).catch(error => {
    if (!channel) reject(error);
    else if (!closed) channel.error(error);
  });
  return promise;
}

const publicOnly = '사용자에게 보여줄 짧은 진행 안내다. 요청에 맞는 검토 대상과 할 일만 한국어 존댓말 한 문장으로 쓴다. 내부 사고, 판단, 정답, 코드, 개인정보, 숫자, 인용은 쓰지 않는다.';

// Hints have a strict disclosure boundary. Only allow neutral, composable status phrases.
const topics = ['질문 내용', '문제 조건', '입력 형식', '출력 형식', '예제 입력', '예제 출력', '코드 흐름', '반복 조건', '실행 결과', '경계 조건'];
const verbs = ['살펴볼게요', '확인해 볼게요', '짚어 볼게요', '정리해 볼게요'];
export const hintProgressPrompt = '\n답변 앞에 한 줄만 [진행] 대상 + 을/를 + 동작. 형식으로 쓴 뒤 줄바꿈하고 본문을 시작한다. '
  + publicOnly + ' 대상은 ' + topics.join('/') + ' 중 하나, 동작은 ' + verbs.join('/') + ' 중 하나. 예: [진행] 입력 형식을 확인해 볼게요.';

export function hintPrefix(publish) {
  let prefix = '';
  let reading = true;
  return (text, end = false) => {
    if (!reading) return text;
    prefix += text;
    if (!end && !prefix.includes('\n') &&
      ('[진행]'.startsWith(prefix) || prefix.startsWith('[진행]'))) return '';
    reading = false;
    if (!prefix.startsWith('[진행]')) return prefix;
    const [first, ...answer] = prefix.split('\n');
    const status = first.slice(4).trim();
    if (topics.some(topic => verbs.some(verb =>
      new RegExp('^' + topic + '[을를] ' + verb + '[.!]?$').test(status)))) publish(status);
    return answer.join('\n');
  };
}

function progressFormat(format) {
  if (format.type !== 'json_schema') return format;
  const { schema } = format.json_schema;
  return { ...format, json_schema: { ...format.json_schema, schema: {
    ...schema, required: ['progress', ...schema.required],
    properties: { progress: { type: 'string' }, ...schema.properties },
  } } };
}

export async function invokeWithProgress(model, publish, messages, options) {
  if (!publish || !options.response_format) return model.invoke(messages, options);
  const [system, ...rest] = messages;
  const prompt = '\n기존 JSON 객체 맨 앞에 "progress" 문자열 필드를 하나 더 넣는다. ' + publicOnly
    + ' 한글과 공백으로 40자 이내에서 살펴볼게요, 확인해 볼게요, 정리해 볼게요, 찾아볼게요 중 하나로 끝낸다. 나머지 필드는 기존 형식 그대로 유지한다.';
  const chunks = await model.stream([{ ...system, content: system.content + prompt }, ...rest],
    { ...options, response_format: progressFormat(options.response_format) });
  let answer;
  let prefix = '';
  let reading = true;
  for await (const chunk of chunks) {
    answer = answer ? answer.concat(chunk) : chunk;
    if (!reading || typeof chunk.content !== 'string') continue;
    prefix += chunk.content;
    const match = /^\s*\{\s*"progress"\s*:\s*"([가-힣 ]{2,40}(?:살펴볼게요|확인해 볼게요|정리해 볼게요|찾아볼게요)[.!]?)"/u.exec(prefix);
    if (match) publish(match[1]);
    reading = !match && prefix.length < 128;
  }
  if (!answer) throw new Error('Empty model response');
  if (typeof answer.content === 'string') {
    try {
      const data = JSON.parse(answer.content);
      if (data && Object.hasOwn(data, 'progress')) {
        delete data.progress;
        answer.content = JSON.stringify(data);
      }
    } catch { /* Original validators handle incomplete JSON and length retries. */ }
  }
  return answer;
}
