import assert from 'node:assert/strict';
import { test } from 'node:test';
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
});
