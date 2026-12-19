import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadLibrary, loadVectors, rankLibrary, sha } from './library.mjs';
import { retrievalMetrics, mean, percentile } from '../evaluation/metrics.mjs';

const lib = loadLibrary(), vectors = loadVectors(lib.manifest);
const file = name => new URL('../evaluation/' + name, import.meta.url);
const raw = readFileSync(file('datasets/questions.jsonl'));
const cases = raw.toString('utf8').trim().split('\n').map(JSON.parse);
const meta = JSON.parse(readFileSync(file('cache/query-vectors.json'), 'utf8'));
const bytes = readFileSync(file('cache/query-vectors.f32'));
if (sha(raw) !== meta.datasetSha || meta.dims !== lib.manifest.dims ||
    bytes.length !== cases.length * meta.dims * 4 ||
    meta.ids.some((id, i) => id !== cases[i]?.id)) throw new Error('评测查询向量已过期');
const queries = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const rows = [];
for (const mode of ['lexical', 'semantic', 'hybrid']) {
  for (const [i, c] of cases.entries()) {
    const start = performance.now();
    const hits = rankLibrary(lib, { question: c.question, mode, vectors,
      queryVector: queries.subarray(i * meta.dims, (i + 1) * meta.dims), k: 5 });
    rows.push({ id: c.id, question: c.question, split: c.split, mode, answerable: c.answerable,
      ms: performance.now() - start, metrics: retrievalMetrics(hits, c.evidence, 5),
      sources: hits.map(h => ({ source: h.source, line: h.line, score: h.score })) });
  }
}
const summary = {};
for (const mode of ['lexical', 'semantic', 'hybrid']) {
  const selected = rows.filter(r => r.mode === mode && r.split === 'test');
  const positive = selected.filter(r => r.answerable);
  summary[mode] = { count: selected.length, answerable: positive.length,
    evidenceRecall: mean(positive.map(r => r.metrics.evidenceRecall)),
    docRecall: mean(positive.map(r => r.metrics.docRecall)),
    mrr: mean(positive.map(r => r.metrics.mrr)),
    ndcg: mean(positive.map(r => r.metrics.ndcg)),
    p95ms: percentile(selected.map(r => r.ms), 0.95) };
}
const report = { librarySha256: lib.manifest.librarySha256, datasetSha: meta.datasetSha,
  split: 'test', k: 5, summary, rows,
  notes: ['仅衡量检索排序。无答案问题不纳入召回均值。',
    '每篇文档最多展示两个段落，并抑制高度重叠的段落。',
    '结构归属核验无法判断问题是否得到事实支持。'] };
const output = new URL('./generated/', import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL('evaluation.json', output), JSON.stringify(report, null, 2) + '\n');
const fmt = n => n == null ? '—' : n.toFixed(3);
let md = '# V6 全库检索评测\n\n| 方法 | 证据召回@5 | 文档召回@5 | MRR@5 | nDCG@5 | P95 ms |\n| --- | --- | --- | --- | --- | --- |\n';
for (const [mode, s] of Object.entries(summary))
  md += '| ' + [mode, fmt(s.evidenceRecall), fmt(s.docRecall), fmt(s.mrr), fmt(s.ndcg), fmt(s.p95ms)].join(' | ') + ' |\n';
md += '\n' + report.notes.map(n => '- ' + n).join('\n') + '\n';
writeFileSync(new URL('evaluation.md', output), md);
writeFileSync(new URL('./REPORT.md', import.meta.url), md);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const table = Object.entries(summary).map(([mode, s]) =>
  '<tr>' + [mode, fmt(s.evidenceRecall), fmt(s.docRecall), fmt(s.mrr), fmt(s.ndcg)].map(x => '<td>' + esc(x) + '</td>').join('') + '</tr>').join('');
const details = cases.filter(c => c.split === 'test').map(c => {
  const runs = rows.filter(r => r.id === c.id).map(r =>
    '<h3>' + esc(r.mode) + ' · 证据召回 ' + esc(fmt(r.metrics?.evidenceRecall)) + '</h3><ol>' +
    r.sources.map(s => '<li>' + esc(s.source) + ':' + esc(s.line) + '</li>').join('') + '</ol>').join('');
  return '<details><summary>' + esc(c.id + ' · ' + c.question) + '</summary>' + runs + '</details>';
}).join('');
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>V6 全库检索评测</title><style>
body{font:16px/1.6 system-ui,sans-serif;color:#24332c;max-width:900px;margin:32px auto;padding:0 20px}
table{border-collapse:collapse;width:100%}td,th{padding:8px;border-bottom:1px solid #ccd5cc;text-align:left}
details{padding:12px;border-bottom:1px solid #ddd}summary{cursor:pointer}a{color:#315d43}
</style><a href="/v6-library.html">返回全库查询</a><h1>V6 全库检索评测</h1>
<p>测试集共 ${summary.lexical.count} 题，其中有答案 ${summary.lexical.answerable} 题。召回指标仅按有答案问题计算。</p>
<table><tr><th>方法</th><th>证据召回@5</th><th>文档召回@5</th><th>MRR@5</th><th>nDCG@5</th></tr>${table}</table>
<p>每篇最多展示两个段落。此评测衡量检索排序，事实支持关系需要人工判断。</p><h2>逐题结果</h2>${details}</html>`;
writeFileSync(new URL('../web-wasm/public/v6-library-report.html', import.meta.url), html);
console.log(md);
