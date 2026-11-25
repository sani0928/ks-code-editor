import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import pg from 'pg';
import { POST as chat } from '../app/api/chatbot/route.js';
import { readChatStream } from '../lib/chatStream.js';

function stream(events) {
  const bytes = new TextEncoder().encode(events);
  let offset = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) controller.close();
      else {
        controller.enqueue(bytes.slice(offset, offset + 3));
        offset += 3;
      }
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
}

test('decodes Korean deltas across byte and event boundaries', async () => {
  const updates = [];
  assert.equal(await readChatStream(stream(
    'data: {"type":"delta","text":"안"}\r\n\r\ndata: {"type":"delta","text":"녕"}\n\ndata: {"type":"done"}\n\n',
  ), update => updates.push(update)), '안녕');
  assert.deepEqual(updates, ['안', '안녕']);
});

test('reports stream errors and unfinished answers', async () => {
  await assert.rejects(readChatStream(stream('data: {"type":"error","message":"서버 오류"}\n\n'), () => {}), /서버 오류/);
  await assert.rejects(readChatStream(stream('data: {"type":"delta","text":"일부"}\n\n'), () => {}), /연결이 끊겼습니다/);
  const quota = { limit: 50, resetsAt: '2026-11-22T15:00:00.000Z' };
  await assert.rejects(readChatStream(Response.json({ error: '한도 소진', code: 'DAILY_LIMIT', quota }, { status: 429 }), () => {}), {
    message: '한도 소진', quota,
  });
  await assert.rejects(readChatStream(Response.json({ error: '요청이 많습니다.' }, { status: 429 }), () => {}), error => (
    error.message === '요청이 많습니다.' && error.quota === undefined
  ));
});

test('chat requires an active member session and personalizes using the stored tier', async (t) => {
  const environment = {
    OPENAI_API_KEY: 'fixture-openai', OPENAI_CHAT_MODEL: '',
    SOLVED_AC_CLIENT_ID: 'fixture-id', SOLVED_AC_CLIENT_SECRET: 'fixture-secret',
    SOLVED_AC_REDIRECT_URI: 'http://localhost:3000/api/auth/solved-ac/callback',
    DATABASE_URL: 'postgres://localhost/fixture',
  };
  for (const [name, value] of Object.entries(environment)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  let tier = null;
  let active = true;
  let allowed = true;
  const tokenRecords = [];
  const session = Buffer.alloc(32, 1).toString('base64url');
  const validHash = createHash('sha256').update(session).digest('hex');
  t.mock.method(pg.Pool.prototype, 'query', async (sql, args) => {
    const [hash] = args;
    if (sql.includes('INSERT INTO member_daily_token_usage')) {
      tokenRecords.push(args);
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO member_daily_usage')) {
      assert.equal(hash, '1');
      assert.match(sql, /SET chatbot_count = usage\.chatbot_count \+ 1/);
      assert.match(sql, /WHERE usage\.chatbot_count \+ usage\.recommendation_count \+ usage\.evaluation_count < /);
      assert.doesNotMatch(sql, /remote_count/);
      return { rows: [{ allowed, daily_limit: 50, usageDate: '2026-11-22', resetsAt: new Date('2026-11-22T15:00:00.000Z') }] };
    }
    assert.match(sql, /s\.expires_at > now\(\)/);
    return { rows: active && hash === validHash ? [{ solved_ac_id: '1', handle: 'fixture_user', tier }] : [] };
  });
  const prompts = [];
  const modelRequests = [];
  const userInputs = [];
  let rejectImages = false;
  let reply = '힌트';
  t.mock.method(ChatOpenAI.prototype, 'stream', async function* (messages) {
    prompts.push(messages[0].content);
    modelRequests.push(this.invocationParams());
    const input = messages.at(-1).content;
    userInputs.push(input);
    if (rejectImages && Array.isArray(input)) {
      throw Object.assign(new Error('Unsupported image input'), { status: 400 });
    }
    const responseText = typeof reply === 'function' ? reply() : reply;
    for (const content of typeof responseText === 'string' ? [responseText] : responseText) yield { content };
    yield { content: '', usage_metadata: { input_tokens: 70, output_tokens: 18, input_token_details: { cache_read: 24 } } };
  });
  const ask = (token, problem, context) => chat(new Request('http://localhost:3000/api/chatbot', {
    method: 'POST',
    headers: token ? { cookie: `ksc-session=${token}`, origin: 'http://localhost:3000' } : {},
    body: JSON.stringify({ messages: [{ role: 'user', content: '힌트를 주세요.' }], profile: { tier: 'Master' }, problem, ...context }),
  }));

  assert.equal((await ask()).status, 401);
  assert.equal((await ask(Buffer.alloc(32, 2).toString('base64url'))).status, 401);
  assert.equal((await ask(session)).status, 403);
  tier = 13;
  assert.equal((await ask(session)).status, 503);
  assert.equal(prompts.length, 0);

  process.env.OPENAI_CHAT_MODEL = 'gpt-6-luna';
  assert.equal(await readChatStream(await ask(session), () => {}), '힌트');
  assert.match(prompts[0], /Gold III/);
  assert.doesNotMatch(prompts[0], /Master/);
  assert.equal(modelRequests[0].model, 'gpt-6-luna');
  assert.equal(modelRequests[0].max_completion_tokens, 1400);
  assert.equal(modelRequests[0].reasoning_effort, 'low');
  assert.equal(modelRequests[0].max_tokens, undefined);
  active = false;
  assert.equal((await ask(session)).status, 401);

  active = true;
  tier = 0;
  process.env.OPENAI_CHAT_MODEL = 'gpt-4o-mini';
  assert.equal(await readChatStream(await ask(session), () => {}), '힌트');
  assert.match(prompts[1], /기초 개념/);
  assert.equal(modelRequests[1].model, 'gpt-4o-mini');
  assert.equal(modelRequests[1].max_tokens, 1400);
  allowed = false;
  const overLimit = await ask(session);
  assert.equal(overLimit.status, 429);
  const quotaError = await overLimit.json();
  assert.match(quotaError.error, /AI 사용 한도\(50회\)/);
  assert.equal(quotaError.code, 'DAILY_LIMIT');
  assert.deepEqual(quotaError.quota, { limit: 50, resetsAt: '2026-11-22T15:00:00.000Z' });
  assert.equal(prompts.length, 2);
  assert.deepEqual(tokenRecords, [
    ['1', '2026-11-22', 'gpt-6-luna', 70, 24, 18],
    ['1', '2026-11-22', 'gpt-4o-mini', 70, 24, 18],
  ]);

  allowed = true;
  const url = 'https://www.acmicpc.net/upload/images/example.png';
  const problem = { images: [{ url, alt: '수식 도식' }, { url: `${url}#duplicate` },
    { url: 'https://storage.googleapis.com/other-bucket/other.png' }, { url: 'https://example.org/other.png' }] };
  assert.equal(await readChatStream(await ask(session, problem), () => {}), '힌트');
  assert.match(userInputs[2][0].text, /수식 도식/);
  assert.deepEqual(userInputs[2].slice(1), [{ type: 'image_url', image_url: { url } }]);

  rejectImages = true;
  assert.match(await readChatStream(await ask(session, problem), () => {}), /문제 이미지를 불러오지 못해[\s\S]+힌트/);
  assert.equal(userInputs.at(-1), userInputs[2][0].text);
  assert.equal(tokenRecords.length, 4);

  const attachments = {
    codeSnapshot: { filename: 'example.py', code: 'print(current)' },
    runEvidence: { filename: 'example.py', status: 'runtime_error', stderr: 'previous run error' },
  };
  assert.equal(await readChatStream(await ask(session, {
    description: 'A'.repeat(6000), timeLimit: '1초', memoryLimit: '128 MB', examples: [{ input: '1', output: '2' }],
  }, { purpose: 'hint', ...attachments }), () => {}), '힌트');
  assert.match(prompts.at(-1), /다음 힌트:.*첨부된 입력과 출력/);
  assert.match(userInputs.at(-1), /이후 생략/);
  const data = JSON.parse(userInputs.at(-1).split('\n')[1]);
  assert.equal(data.problem.timeLimit, '1초');
  assert.equal(data.problem.memoryLimit, '128 MB');
  assert.deepEqual(data.problem.examples, [{ input: '1', output: '2' }]);
  assert.deepEqual(data.codeSnapshot, attachments.codeSnapshot);
  assert.deepEqual(data.runEvidence, attachments.runEvidence);
  await readChatStream(await ask(session, null, { purpose: 'review' }), () => {});
  assert.match(prompts.at(-1), /다음 힌트:/);
  await readChatStream(await ask(session, null, { purpose: 'understand', ...attachments }), () => {});
  assert.match(prompts.at(-1), /문제 이해:.*코드나 실행 결과가 첨부되면/);
  await readChatStream(await ask(session, null, { purpose: 'counterexample' }), () => {});
  assert.match(prompts.at(-1), /입력·기대 출력·코드를 따라 계산한 출력/);
  const marker = String.fromCharCode(96).repeat(3);
  reply = [marker.slice(0, 2), marker.slice(2) + 'python\nprint(input())\n', marker];
  const items = [];
  const guarded = await readChatStream(await ask(session, null, { hideAnswer: true }), value => items.push(value));
  assert.match(guarded, /제출용 코드는 숨겼어요/);
  assert.doesNotMatch(items.join(' '), /print\(/);
  assert.match(await readChatStream(await ask(session, null, { hideAnswer: false }), () => {}), /print\(input\(\)\)/);
  reply = marker + 'text\n1 -2\n' + marker;
  assert.equal(await readChatStream(await ask(session, null, { purpose: 'counterexample' }), () => {}), reply);
  let modelAttempts = 0;
  reply = () => ++modelAttempts === 1 ? '입력: -3 2\n기대 출력: -1\n실제 출력: 5'
    : '**입력:** 1 -2\n기대 출력: -1\n실제 출력: 3';
  const counterexample = await readChatStream(await ask(session, null, {
    purpose: 'counterexample', sample: { input: '-3 2', code: 'print(abs(a)+abs(b))' },
  }), () => {});
  assert.equal(modelAttempts, 2);
  assert.match(counterexample, /1 -2/);
  assert.doesNotMatch(counterexample, /-3 2/);
});
