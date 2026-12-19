import { pipeline, env } from '@huggingface/transformers';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const evalDir = new URL('../evaluation/', import.meta.url);
const raw = await readFile(new URL('datasets/questions.jsonl', evalDir), 'utf8');
const cases = raw.trim().split('\n').map(JSON.parse);
const hash = x => createHash('sha256').update(x).digest('hex');
const modelPath = new URL('./public/models/Xenova/bge-m3/onnx/model_quantized.onnx', import.meta.url);
const modelSha = hash(await readFile(modelPath));
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = fileURLToPath(new URL('./public/models/', import.meta.url));
const extractor = await pipeline('feature-extraction', 'Xenova/bge-m3', { device: 'cpu', dtype: 'q8' });
const vectors = [], timings = [];
let dims = 0;
for (const c of cases) {
  const start = performance.now();
  const tensor = await extractor(c.question, { pooling: 'cls', normalize: true });
  timings.push(performance.now() - start);
  dims ||= tensor.data.length;
  if (tensor.data.length !== dims) throw new Error('维度不一致');
  vectors.push(...tensor.data);
}
const binary = Buffer.alloc(vectors.length * 4);
vectors.forEach((x, i) => binary.writeFloatLE(x, i * 4));
await mkdir(new URL('cache/', evalDir), { recursive: true });
await writeFile(new URL('cache/query-vectors.f32', evalDir), binary);
await writeFile(new URL('cache/query-vectors.json', evalDir), JSON.stringify({
  datasetSha: hash(raw), modelSha, dims, ids: cases.map(c => c.id), timings,
  runtime: 'Transformers.js 3.8.1 / ONNX CPU q8 / CLS normalized'
}, null, 2));
console.log('已生成 ' + cases.length + ' 个问题向量');
