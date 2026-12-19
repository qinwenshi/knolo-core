import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource } from '@knolo/core/kar/authoring';

const file = name => new URL('../dist/' + name, import.meta.url);
const output = new URL('./generated/', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const originalBytes = readFileSync(file('knowledge.v5'));
const original = mountKnowledgeImageV5(originalBytes);
const indexBytes = readFileSync(file('semantic-index.json'));
const index = JSON.parse(indexBytes);
if (index.version !== 1 || index.stateRoot !== original.stateRoot) throw new Error('语义索引与原始镜像不匹配');
const vectors = readFileSync(file('semantic-vectors.f32'));
if (vectors.length !== index.passages.length * index.dims * 4) throw new Error('向量长度不匹配');

const parents = new Map(original.objects.filter(o => o.kind === 'chunk').map(o => [o.id, o]));
const groups = new Map();
const decoder = new TextDecoder();
for (const [vectorIndex, p] of index.passages.entries()) {
  const parent = parents.get(p.objectId);
  if (!parent || parent.meta.docId !== p.source) throw new Error('段落来源不匹配 ' + p.source);
  const full = decoder.decode(parent.bytes);
  if (!Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) ||
      p.start < 0 || p.end > full.length || p.start >= p.end) throw new Error('段落位置无效');
  const text = full.slice(p.start, p.end);
  const entry = { vectorIndex, start: p.start, end: p.end, line: p.line, heading: p.heading, text };
  if (!groups.has(p.objectId)) groups.set(p.objectId, []);
  groups.get(p.objectId).push(entry);
}
if (groups.size !== parents.size) throw new Error('存在没有段落的文档');
mkdirSync(output, { recursive: true });
let total = 0, characters = 0, nonWhitespace = 0;
const shards = [];
const encoder = new TextEncoder();
for (const parent of [...parents.values()].sort((a, b) => a.meta.docId.localeCompare(b.meta.docId, 'en'))) {
  const docId = parent.meta.docId;
  const full = decoder.decode(parent.bytes);
  const passages = groups.get(parent.id).sort((a, b) => a.start - b.start || a.vectorIndex - b.vectorIndex);
  let covered = 0;
  for (const p of passages) {
    if (/\S/u.test(full.slice(covered, p.start))) throw new Error('原文存在未覆盖区间 ' + docId);
    covered = Math.max(covered, p.end);
  }
  if (/\S/u.test(full.slice(covered))) throw new Error('原文末尾未覆盖 ' + docId);
  characters += full.length;
  nonWhitespace += full.replace(/\s/gu, '').length;
  const root = 'document';
  const concepts = { [root]: { label: docId } };
  const evidence = {}, relations = [], bindings = [], requirements = [];
  const objects = passages.map((p, i) => {
    const key = 'p' + String(i).padStart(4, '0');
    p.key = key;
    p.source = docId + '#' + key;
    concepts[key] = { label: (p.heading || key).slice(0, 2000) };
    evidence[key] = { source: p.source };
    relations.push({ from: root, type: 'contains', to: key });
    bindings.push({ concept: key, evidence: key, requirements: [key] });
    requirements.push(key);
    return { kind: 'chunk', bytes: encoder.encode(p.text), meta: {
      source: p.source, originObjectId: parent.id, startUtf16: String(p.start), endUtf16: String(p.end),
    } };
  });
  const image = createKnowledgeImageV5({ actor: 'reading-knowledge-v6-library', sequence: 1, objects });
  const mounted = mountKnowledgeImageV5(image.bytes);
  const bySource = new Map(mounted.objects.map(o => [o.meta.source, o.id]));
  for (const p of passages) {
    p.objectId = bySource.get(p.source);
    if (!p.objectId) throw new Error('段落对象缺失');
    evidence[p.key] = { objectId: p.objectId };
  }
  const source = { format: 'ceg-source-1', concepts, evidence, relations, bindings, requirements };
  const compiled = compileCegSource({ source, image: image.bytes });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
  shards.push(JSON.stringify({
    docId, namespace: parent.meta.namespace, originObjectId: parent.id, stateRoot: mounted.stateRoot,
    image: Buffer.from(image.bytes).toString('base64'), graph: compiled.sidecar, passages,
  }));
  total += passages.length;
}
// Preserve explicit wiki links as document mentions with their original offsets.
const byTitle = new Map(), byPath = new Map();
for (const parent of parents.values()) {
  const path = parent.meta.docId;
  const title = path.split('/').at(-1).replace(/\.md$/iu, '');
  byPath.set(path, path);
  if (!byTitle.has(title)) byTitle.set(title, []);
  byTitle.get(title).push(path);
}
const mentions = [], unresolved = [];
for (const parent of parents.values()) {
  const text = decoder.decode(parent.bytes), from = parent.meta.docId;
  for (const match of text.matchAll(/\[\[([^\]\n]+)\]\]/gu)) {
    const target = match[1].split('|')[0].split('#')[0].trim();
    const candidates = byTitle.get(target.replace(/\.md$/iu, '')) ?? [];
    const to = byPath.get(target) ?? (candidates.length === 1 ? candidates[0] : null);
    const ref = { from, target, start: match.index, end: match.index + match[0].length };
    if (to) mentions.push({ ...ref, to });
    else unresolved.push({ ...ref, reason: candidates.length > 1 ? 'ambiguous' : 'missing' });
  }
}
const linkData = JSON.stringify({ mentions, unresolved });
writeFileSync(new URL('links.json', output), linkData);
const data = shards.join('\n') + '\n';
const manifest = {
  version: 1, originalStateRoot: original.stateRoot, originalImageSha256: sha(originalBytes), semanticIndexSha256: sha(indexBytes),
  vectorsSha256: sha(vectors), model: index.model, modelDigest: index.modelDigest, dims: index.dims,
  documents: shards.length, passages: total, originalUtf16Units: characters,
  nonWhitespaceUtf16Units: nonWhitespace, coverage: 'all-non-whitespace',
  librarySha256: sha(data), linksSha256: sha(linkData),
  explicitMentions: mentions.length, unresolvedMentions: unresolved.length, relationMeaning: 'document-contains-passage',
};
writeFileSync(new URL('library.jsonl.tmp', output), data);
renameSync(new URL('library.jsonl.tmp', output), new URL('library.jsonl', output));
writeFileSync(new URL('manifest.json', output), JSON.stringify(manifest, null, 2) + '\n');
console.log('全库 V6 索引已生成', manifest);
