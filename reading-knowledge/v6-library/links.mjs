import { loadLibrary } from './library.mjs';
const query = process.argv.slice(2).join(' ').trim();
if (!query) {
  console.error('用法 node reading-knowledge/v6-library/links.mjs "王兴"');
  process.exit(1);
}
const lib = loadLibrary();
const matches = lib.shards.filter(s => s.docId === query ||
  s.docId.split('/').at(-1).replace(/\.md$/iu, '') === query);
if (matches.length !== 1) {
  console.log(matches.length ? '请使用完整文档路径\n' + matches.map(m => m.docId).join('\n') : '没有匹配文档');
  process.exit(0);
}
const doc = matches[0].docId;
for (const [label, refs, field] of [
  ['引用的文档', lib.links.mentions.filter(r => r.from === doc), 'to'],
  ['引用本文的文档', lib.links.mentions.filter(r => r.to === doc), 'from'],
]) {
  console.log(label);
  for (const path of [...new Set(refs.map(r => r[field]))]) console.log('  ' + path);
}
