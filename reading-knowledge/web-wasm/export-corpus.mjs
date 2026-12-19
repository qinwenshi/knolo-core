import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { mountKnowledgeImageV5 } from '../../packages/core/dist/index.js';
const file = name => new URL('../dist/' + name, import.meta.url);
const image = mountKnowledgeImageV5(await readFile(file('knowledge.v5')));
const index = JSON.parse(await readFile(file('semantic-index.json'), 'utf8'));
if (index.stateRoot !== image.stateRoot) throw new Error('V5 与索引不匹配');
const objects = new Map(image.objects.map(o => [o.id, o]));
const decoder = new TextDecoder();
const passages = index.passages.map(p => ({
  source: p.source, line: p.line, heading: p.heading,
  text: decoder.decode(objects.get(p.objectId).bytes).slice(p.start, p.end)
}));
const out = name => new URL('./public/' + name, import.meta.url);
const vectors = await readFile(file('semantic-vectors.f32'));
const vectorsSha = createHash('sha256').update(vectors).digest('hex');
await writeFile(out('corpus.json'), JSON.stringify({ stateRoot: image.stateRoot, dims: index.dims, vectorsSha, passages }));
await writeFile(out('vectors.f32'), vectors);
console.log('已导出 ' + passages.length + ' 个段落');
