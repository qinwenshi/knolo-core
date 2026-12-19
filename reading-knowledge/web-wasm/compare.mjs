import { pipeline, env } from '@huggingface/transformers';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = fileURLToPath(new URL('./public/models/', import.meta.url));
const corpus = JSON.parse(await readFile(new URL('./public/corpus.json', import.meta.url)));
const vectors = await readFile(new URL('./public/vectors.f32', import.meta.url));
const extractor = await pipeline('feature-extraction', 'Xenova/bge-m3', { device: 'cpu', dtype: 'q8' });
for (const i of [0, 30, 150, 350, 700, 1000]) {
  const p = corpus.passages[i];
  const tensor = await extractor(p.heading + '\n' + p.text, { pooling: 'cls', normalize: true });
  let dot = 0;
  for (let j = 0; j < corpus.dims; j++) dot += tensor.data[j] * vectors.readFloatLE((i * corpus.dims + j) * 4);
  console.log(i, p.source, 'cross-runtime cosine', dot.toFixed(4));
}
