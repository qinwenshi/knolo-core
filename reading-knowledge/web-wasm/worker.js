import { pipeline, env } from '@huggingface/transformers';
import { rankPassages, selectPassages } from '../retrieval.mjs';
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.backends.onnx.wasm.wasmPaths = '/ort/';
env.backends.onnx.wasm.numThreads = 1;
let extractor, corpus, vectors;
const status = message => postMessage({ type: 'status', message });
async function init() {
  status('正在读取本地知识库…');
  const [c, v] = await Promise.all([fetch('/corpus.json'), fetch('/vectors.f32')]);
  if (!c.ok || !v.ok) throw new Error('无法读取知识库索引');
  corpus = await c.json();
  vectors = new Float32Array(await v.arrayBuffer());
  if (vectors.length !== corpus.passages.length * corpus.dims) throw new Error('向量索引长度错误');
  status('正在加载本地 BGE-M3 WASM 模型，首次加载可能需要一些时间…');
  extractor = await pipeline('feature-extraction', 'Xenova/bge-m3', { device: 'wasm', dtype: 'q8' });
  postMessage({ type: 'ready', count: corpus.passages.length });
}
self.onmessage = async ({ data }) => {
  if (data.type !== 'search' || !extractor) return;
  try {
    const start = performance.now();
    const tensor = await extractor(data.question, { pooling: 'cls', normalize: true });
    const q = tensor.data;
    if (q.length !== corpus.dims) throw new Error('查询向量维度不匹配');
    const ranked = rankPassages({ passages: corpus.passages, vectors, dims: corpus.dims,
      queryVector: q, question: data.question, method: 'app' });
    const items = selectPassages(ranked, 5);
    postMessage({ type: 'results', items, ms: Math.round(performance.now() - start) });
  } catch (error) { postMessage({ type: 'error', message: error.message }); }
};
init().catch(error => postMessage({ type: 'error', message: error.message }));
