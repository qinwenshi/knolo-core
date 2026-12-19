import { loadLibrary, loadVectors, rankLibrary, traceSelection } from './library.mjs';
import { embed, model, modelDigest } from '../embedding.mjs';

const args = process.argv.slice(2);
const mode = args.includes('--hybrid') ? 'hybrid' : args.includes('--semantic') ? 'semantic' : 'lexical';
const json = args.includes('--json');
const question = args.filter(a => !['--hybrid', '--semantic', '--json'].includes(a)).join(' ').trim();
if (!question) {
  console.error('用法 node reading-knowledge/v6-library/query.mjs [--hybrid|--semantic] [--json] "问题"');
  process.exit(1);
}
const lib = loadLibrary();
let queryVector, vectors;
if (mode !== 'lexical') {
  if (lib.manifest.model !== model || lib.manifest.modelDigest !== await modelDigest())
    throw new Error('本机模型与索引模型不匹配');
  [queryVector] = await embed([question]);
  vectors = loadVectors(lib.manifest);
}
const hits = rankLibrary(lib, { question, mode, queryVector, vectors });
const traces = await traceSelection(question, hits);
const passages = hits.map(({ source, line, heading, start, end, text, score, objectId }) =>
  ({ source, line, heading, start, end, text, score, objectId }));
if (json) console.log(JSON.stringify({ question, mode, passages, traces }, null, 2));
else {
  console.log('检索方式', mode, '· 段落归属已核验', traces.length, '篇');
  if (!hits.length) console.log('没有匹配段落。');
  passages.forEach((p, i) => console.log('\n' + (i + 1) + '. ' + p.source + ':' + p.line +
    ' · ' + p.heading + '\n' + p.text));
  console.log('\n结果为原文摘录，相关性和观点支持关系仍需人工判断。');
}
