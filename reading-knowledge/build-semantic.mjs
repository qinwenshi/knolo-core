import { readFile, writeFile, rename } from 'node:fs/promises';
import { mountKnowledgeImageV5 } from '../packages/core/dist/index.js';
import { model, modelDigest, embed } from './embedding.mjs';

const file = name => new URL('./dist/' + name, import.meta.url);
const image = mountKnowledgeImageV5(await readFile(file('knowledge.v5')));
const digest = await modelDigest();
const decoder = new TextDecoder('utf-8', { fatal: true });
const passages = [];
for (const object of image.objects) {
  if (object.kind !== 'chunk') continue;
  const text = decoder.decode(object.bytes);
  const headings = [...text.matchAll(/^#{1,6}\s+(.+)$/gmu)].map(m => ({ at: m.index, title: m[1] }));
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + 1000, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end);
      if (newline > start + 600) end = newline + 1;
    }
    // Do not split a UTF-16 surrogate pair.
    if (end < text.length && /[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
    const body = text.slice(start, end);
    const heading = headings.findLast(h => h.at <= start)?.title ?? '';
    if (body.trim()) passages.push({ objectId: object.id, source: object.meta.docId ?? '',
      start, end, line: text.slice(0, start).split('\n').length, heading });
    if (end === text.length) break;
    // Advance to a line boundary when possible, retaining a small overlap.
    const next = text.indexOf('\n', end - 120);
    start = next >= 0 && next + 1 < end ? next + 1 : end;
  }
}
console.log(`准备为 ${passages.length} 个段落生成向量`);
const vectors = [];
let dims = 0;
for (let i = 0; i < passages.length; i += 16) {
  const batch = passages.slice(i, i + 16);
  const inputs = batch.map(p => p.heading + '\n' +
    new TextDecoder().decode(image.objects.find(o => o.id === p.objectId).bytes).slice(p.start, p.end));
  for (const v of await embed(inputs)) {
    dims ||= v.length;
    if (v.length !== dims) throw new Error('向量维度不一致');
    vectors.push(v);
  }
  if (i % 160 === 0) console.log(`已处理 ${Math.min(i + 16, passages.length)}/${passages.length}`);
}
if (await modelDigest() !== digest) throw new Error('构建期间模型发生变化');
const binary = Buffer.alloc(vectors.length * dims * 4);
let offset = 0;
for (const vector of vectors) for (const x of vector) { binary.writeFloatLE(x, offset); offset += 4; }
const index = { version: 1, stateRoot: image.stateRoot, model, modelDigest: digest, dims, passages };
await writeFile(file('semantic-vectors.tmp'), binary);
await writeFile(file('semantic-index.tmp'), JSON.stringify(index));
await rename(file('semantic-vectors.tmp'), file('semantic-vectors.f32'));
await rename(file('semantic-index.tmp'), file('semantic-index.json'));
console.log(`语义索引完成：${passages.length} 段，${dims} 维`);
