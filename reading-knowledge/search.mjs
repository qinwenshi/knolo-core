import { readFile } from 'node:fs/promises';
import { mountKnowledgeImageV5 } from '../packages/core/dist/index.js';
import { model, modelDigest, embed } from './embedding.mjs';

const question = process.argv.slice(2).join(' ').trim();
if (!question) {
  console.error('用法：node search.mjs "王兴的方法论"');
  process.exit(1);
}
try {
  const file = name => new URL('./dist/' + name, import.meta.url);
  const [imageBytes, indexText, vectors] = await Promise.all([
    readFile(file('knowledge.v5')), readFile(file('semantic-index.json'), 'utf8'),
    readFile(file('semantic-vectors.f32'))
  ]);
  const image = mountKnowledgeImageV5(imageBytes);
  const index = JSON.parse(indexText);
  if (index.version !== 1 || index.stateRoot !== image.stateRoot)
    throw new Error('语义索引与 V5 镜像不匹配，请运行 node build-semantic.mjs。');
  if (index.model !== model || index.modelDigest !== await modelDigest())
    throw new Error('向量模型已变化，请重新构建语义索引。');
  if (!Number.isInteger(index.dims) || index.dims <= 0 ||
      vectors.length !== index.passages.length * index.dims * 4)
    throw new Error('语义向量文件长度错误，请重新构建索引。');
  const [query] = await embed([question]);
  if (query.length !== index.dims) throw new Error('查询向量维度不匹配。');
  const objects = new Map(image.objects.filter(o => o.kind === 'chunk').map(o => [o.id, o]));
  const subject = question.match(/^([\p{Script=Han}a-z0-9]{2,8})的(.+)$/u)?.[1];
  const ranked = index.passages.map((p, i) => {
    const object = objects.get(p.objectId);
    if (!object) throw new Error('索引指向不存在的段落。');
    const text = new TextDecoder().decode(object.bytes).slice(p.start, p.end);
    let similarity = 0;
    for (let j = 0; j < query.length; j++)
      similarity += query[j] * vectors.readFloatLE((i * query.length + j) * 4);
    const title = p.source.split('/').at(-1)?.replace(/\.md$/iu, '');
    // Prefer the requested person's own page while retaining related references.
    const bonus = subject && title === subject ? 0.12 : 0;
    return { ...p, text, similarity, rank: similarity + bonus };
  }).sort((a, b) => b.rank - a.rank);
  const selected = [];
  for (const p of ranked) {
    if (selected.some(q => q.objectId === p.objectId && p.start < q.end && q.start < p.end)) continue;
    selected.push(p);
    if (selected.length === 5) break;
  }
  for (const [i, p] of selected.entries()) {
    console.log('\n' + (i + 1) + '. ' + p.source + ':' + p.line +
      '  语义相似度 ' + p.similarity.toFixed(3) +
      (p.rank !== p.similarity ? '  （人物页面优先）' : '') +
      '\n   ' + p.heading + '\n' + p.text.trim());
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
