export const endpoint = 'http://127.0.0.1:11434';
export const model = 'bge-m3:latest';

async function request(path, options) {
  let response;
  try {
    response = await fetch(endpoint + path, options);
  } catch (error) {
    throw new Error('无法连接本机 Ollama，请先启动 Ollama。', { cause: error });
  }
  if (!response.ok) throw new Error(`Ollama 请求失败：${response.status} ${await response.text()}`);
  return response.json();
}
export async function modelDigest() {
  const { models } = await request('/api/tags');
  const found = models.find(m => m.name === model || m.model === model);
  if (!found?.digest) throw new Error(`本机缺少模型 ${model}`);
  return found.digest;
}
export async function embed(input) {
  const { embeddings } = await request('/api/embed', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input, truncate: false })
  });
  if (!Array.isArray(embeddings) || embeddings.length !== input.length)
    throw new Error('向量数量不匹配');
  return embeddings.map(vector => {
    if (!Array.isArray(vector) || !vector.length || !vector.every(Number.isFinite))
      throw new Error('向量格式错误');
    const norm = Math.hypot(...vector);
    if (!norm) throw new Error('模型返回零向量');
    return Float32Array.from(vector, x => x / norm);
  });
}
