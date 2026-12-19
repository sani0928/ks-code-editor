export async function readChatStream(response, onDelta, onProgress) {
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data?.error || '챗봇에 연결하지 못했습니다.');
    if (data?.code === 'DAILY_LIMIT') error.quota = data.quota;
    throw error;
  }
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new Error('챗봇 응답 형식이 올바르지 않습니다.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? '';
      if (done && buffer.trim()) events.push(buffer);
      for (const event of events) {
        const json = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!json) continue;
        const data = JSON.parse(json);
        if (data.type === 'error') throw new Error(data.message || '답변 생성에 실패했습니다.');
        if (!answer && data.type === 'progress' && typeof data.text === 'string') onProgress?.(data.text);
        if (data.type === 'delta' && typeof data.text === 'string') {
          answer += data.text;
          onDelta(answer);
        }
        if (data.type === 'done' && answer.trim()) return answer;
      }
      if (done) throw new Error('답변이 끝나기 전에 연결이 끊겼습니다.');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
