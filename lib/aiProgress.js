// Set to false to restore skeleton-only loading and the original API protocol.
export const aiProgressEnabled = true;
export const progressHeaders = aiProgressEnabled ? { 'X-KS-Progress': '1' } : {};

export async function fetchWithProgress(url, options, onProgress) {
  const response = await fetch(url, { ...options, headers: { ...options.headers, ...progressHeaders } });
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) return response;

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('응답이 끝나기 전에 연결이 끊겼어요.');
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === 'result') return Response.json(event.body, { status: event.status });
        if (event.type === 'progress' && !options.signal?.aborted) onProgress(event.text);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
