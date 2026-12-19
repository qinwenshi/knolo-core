import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource } from '@knolo/core/kar/authoring';

const output = new URL('./output/', import.meta.url);
const original = mountKnowledgeImageV5(readFileSync(new URL('../dist/knowledge.v5', import.meta.url)));
const docId = 'content/philosophies/产品思维.md';
const matches = original.objects.filter(o => o.kind === 'chunk' && o.meta?.docId === docId);
if (matches.length !== 1) throw new Error('原始笔记定位失败');
const parent = matches[0];
const text = new TextDecoder().decode(parent.bytes);

function paragraph(heading, index) {
  const marker = '\n## ' + heading + '\n';
  const start = text.indexOf(marker);
  if (start < 0 || text.indexOf(marker, start + 1) >= 0) throw new Error('章节定位失败 ' + heading);
  const sectionStart = start + marker.length;
  const next = text.indexOf('\n## ', sectionStart);
  const section = text.slice(sectionStart, next < 0 ? text.length : next);
  const paragraphs = [...section.matchAll(/[^\n]+(?:\n(?!\n)[^\n]+)*/gu)];
  const match = paragraphs[index];
  if (!match) throw new Error('段落定位失败 ' + heading);
  const offset = sectionStart + match.index;
  return { text: match[0], start: offset, end: offset + match[0].length, heading };
}

const excerpts = {
  value: paragraph('有用优先于好用', 0),
  boundary: paragraph('有用优先于好用', 1),
  repeat: paragraph('"不贰过"原则', 0),
};
const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  actor: 'reading-knowledge-v6-pilot',
  sequence: 1,
  objects: Object.entries(excerpts).map(([key, item]) => ({
    kind: 'chunk',
    bytes: encoder.encode(item.text),
    meta: { source: docId + '#' + key, originObjectId: parent.id, heading: item.heading,
      startUtf16: String(item.start), endUtf16: String(item.end) },
  })),
});
const mounted = mountKnowledgeImageV5(image.bytes);
const provenance = {
  originalStateRoot: original.stateRoot, originalObjectId: parent.id, docId,
  offsetUnit: 'UTF-16 code units',
  excerpts: Object.fromEntries(Object.entries(excerpts).map(([key, item]) => {
    const object = mounted.objects.find(o => o.meta?.source === docId + '#' + key);
    if (!object || text.slice(item.start, item.end) !== item.text) throw new Error('段落来源不匹配');
    return [key, { objectId: object.id, source: docId, heading: item.heading, start: item.start, end: item.end }];
  })),
};
const source = {
  format: 'ceg-source-1',
  concepts: {
    'wang-product': { label: '王兴的产品思维' },
    'user-value': { label: '有用优先于好用' },
    'usability-boundary': { label: '易用性的边界' },
    'avoid-repeat': { label: '避免用户重复受挫' },
  },
  evidence: Object.fromEntries(Object.entries(provenance.excerpts).map(([key, item]) => [key, { objectId: item.objectId }])),
  relations: [
    { from: 'wang-product', type: 'supports', to: 'user-value' },
    { from: 'wang-product', type: 'qualifies', to: 'usability-boundary' },
    { from: 'wang-product', type: 'applies', to: 'avoid-repeat' },
  ],
  bindings: [
    { concept: 'user-value', evidence: 'value', requirements: ['user-value'] },
    { concept: 'usability-boundary', evidence: 'boundary', requirements: ['usability-boundary'] },
    { concept: 'avoid-repeat', evidence: 'repeat', requirements: ['avoid-repeat'] },
  ],
  requirements: ['user-value', 'usability-boundary', 'avoid-repeat'],
};
const compiled = compileCegSource({ source, image: image.bytes });
if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
mkdirSync(output, { recursive: true });
const json = (name, value) => writeFileSync(new URL(name, output), JSON.stringify(value, null, 2) + '\n');
writeFileSync(new URL('knowledge.v5', output), image.bytes);
json('provenance.json', provenance);
json('knowledge.ceg.json', source);
writeFileSync(new URL('knowledge.kar.json', output), compiled.bytes);
console.log('V6 试点已构建', { excerpts: mounted.objects.length, stateRoot: mounted.stateRoot, diagnostics: compiled.diagnostics });
