export async function readJson(request, maxBytes) {
  if (!request.body) return { status: 400 };
  if (Number(request.headers.get('content-length')) > maxBytes) return { status: 413 };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { status: 413 };
      }
      chunks.push(value);
    }
    return { value: JSON.parse(Buffer.concat(chunks, size).toString('utf8')) };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}
