import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatOpenAI } from '@langchain/openai';
import { fetchWithProgress, progressHeaders } from '../lib/aiProgress.js';
import { hintPrefix, invokeWithProgress, withProgress } from '../lib/aiProgressServer.js';
import { readChatStream } from '../lib/chatStream.js';

test('hint status across chunks never becomes a hint or bypasses the answer gate', async () => {
  const seen = [];
  const split = hintPrefix(text => seen.push(text));
  assert.equal(split('[진'), '');
  assert.equal(split('행] 입력 형식을 확인해 볼게요.\n본문'), '본문');
  assert.equal(split('입니다.'), '입니다.');
  assert.equal(hintPrefix(text => seen.push(text))('[진행] 정답은 42예요.\n안내'), '안내');
  assert.deepEqual(seen, ['입력 형식을 확인해 볼게요.']);
  assert.equal(hintPrefix(assert.fail)('[제목] 일반 답변'), '[제목] 일반 답변');
  const events = [{ type: 'progress', text: '안내' }, { type: 'delta', text: '본문' }, { type: 'done' }];
  const response = new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
    { headers: { 'Content-Type': 'text/event-stream' } });
  assert.equal(await readChatStream(response, value => assert.equal(value, '본문'), text => seen.push(text)), '본문');
  assert.equal(seen.at(-1), '안내');
});

test('one streamed SDK call keeps structured output, usage and finish metadata', async () => {
  let calls = 0;
  const seen = [];
  const model = new ChatOpenAI({ apiKey: 'fixture', model: 'gpt-4o-mini', maxRetries: 0,
    configuration: { fetch: async (_, init) => {
      calls++;
      const request = JSON.parse(init.body);
      assert.equal(request.stream, true);
      assert.equal(request.stream_options.include_usage, true);
      assert.deepEqual(request.response_format.json_schema.schema.required, ['progress', 'score']);
      const parts = ['{"pro', 'gress":"입력 범위를 살펴볼게요."', ',"score":42}'];
      const chunks = parts.map((content, i) => ({ choices: [{ index: 0, delta: { role: 'assistant', content },
        finish_reason: i === 2 ? 'stop' : null }] }));
      chunks.push({ choices: [], usage: { prompt_tokens: 22, completion_tokens: 14, total_tokens: 36 } });
      return new Response(chunks.map(c => 'data: ' + JSON.stringify(c) + '\n\n').join('') + 'data: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } });
    } } });
  const format = { type: 'json_schema', json_schema: { name: 'review', strict: true, schema: { type: 'object',
    properties: { score: { type: 'integer' } }, required: ['score'], additionalProperties: false } } };
  const answer = await invokeWithProgress(model, text => seen.push(text), [{ role: 'system', content: '평가' }],
    { response_format: format });
  assert.equal(calls, 1);
  assert.deepEqual(seen, ['입력 범위를 살펴볼게요.']);
  assert.equal(answer.content, '{"score":42}');
  assert.equal(answer.usage_metadata.output_tokens, 14);
  assert.equal(answer.response_metadata.finish_reason, 'stop');
  assert.deepEqual(format.json_schema.schema.required, ['score']);
});

test('status arrives before result, late errors retain status and legacy requests use JSON', async t => {
  const ready = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (url, options) => withProgress(new Request(url, options), async (_, publish) => {
    publish('조건을 확인할게요.');
    publish('중복');
    await ready.promise;
    return Response.json({ error: '오류' }, { status: 502 });
  }));
  const seen = [];
  const result = await fetchWithProgress('https://example.test', {}, text => { seen.push(text); ready.resolve(); });
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { error: '오류' });
  assert.deepEqual(seen, ['조건을 확인할게요.']);
  for (const headers of [{}, progressHeaders]) {
    const res = await withProgress(new Request('https://example.test', { headers }), async () => Response.json({}, { status: 429 }));
    assert.equal(res.status, 429);
  }
});

test('broken stream is not mistaken for a result', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{"type":"progress","text":"안내"}\n',
    { headers: { 'Content-Type': 'application/x-ndjson' } }));
  await assert.rejects(fetchWithProgress('/', {}, () => {}), /끊겼어요/);
});
