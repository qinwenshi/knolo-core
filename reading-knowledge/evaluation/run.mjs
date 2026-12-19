import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createLexicalIndex, rankPassages, selectPassages } from '../retrieval.mjs';
import { retrievalMetrics, mean, percentile, calibrate, abstentionStats } from './metrics.mjs';
const here = path => new URL(path, import.meta.url);
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const split = arg('--split') || 'test';
if (!['dev','test','all'].includes(split)) throw new Error('split must be dev, test or all');
const methods = ['lexical','semantic','hybrid','app'];
const ks = [1,3,5,10];
const hash = x => createHash('sha256').update(x).digest('hex');
const raw = await readFile(here('datasets/questions.jsonl'), 'utf8');
const cases = raw.trim().split('\n').map(JSON.parse);
const corpusRaw = await readFile(here('../web-wasm/public/corpus.json'));
const corpus = JSON.parse(corpusRaw);
const vectorBytes = await readFile(here('../web-wasm/public/vectors.f32'));
const vectors = new Float32Array(vectorBytes.buffer.slice(vectorBytes.byteOffset, vectorBytes.byteOffset + vectorBytes.byteLength));
if (hash(vectorBytes) !== corpus.vectorsSha) throw new Error('语义向量文件与导出清单不匹配');
const qmeta = JSON.parse(await readFile(here('cache/query-vectors.json'), 'utf8'));
const qb = await readFile(here('cache/query-vectors.f32'));
const qvectors = new Float32Array(qb.buffer.slice(qb.byteOffset, qb.byteOffset + qb.byteLength));
if (hash(raw) !== qmeta.datasetSha || qmeta.dims !== corpus.dims ||
    qvectors.length !== cases.length * corpus.dims || vectors.length !== corpus.passages.length * corpus.dims ||
    qmeta.ids.some((id, i) => id !== cases[i]?.id)) throw new Error('索引或问题向量过期，请重新生成');
const ids = new Set();
for (const c of cases) {
  if (ids.has(c.id) || c.answerable !== Boolean(c.evidence.length)) throw new Error('无效案例 ' + c.id);
  ids.add(c.id);
  for (const e of c.evidence) {
    if (!Number.isInteger(e.grade) || e.grade < 1 || e.grade > 3 ||
        !corpus.passages.some(p => p.source === e.source && p.text.includes(e.quote)))
      throw new Error('证据未映射到段落 ' + c.id + ' ' + e.source);
  }
}
const lexicalIndex = createLexicalIndex(corpus.passages);
const rows = [];
for (const method of methods) {
  for (const [i, c] of cases.entries()) {
    const start = performance.now();
    const ranked = rankPassages({ passages: corpus.passages, vectors, dims: corpus.dims,
      queryVector: qvectors.subarray(i * corpus.dims, (i + 1) * corpus.dims),
      question: c.question, method, lexicalIndex });
    const hits = selectPassages(ranked, 10);
    const elapsedMs = performance.now() - start;
    const metrics = Object.fromEntries(ks.map(k => [k, retrievalMetrics(hits, c.evidence, k)]));
    rows.push({ id: c.id, split: c.split, type: c.type, question: c.question, answerable: c.answerable,
      method, reference: c.reference, evidence: c.evidence, confidence: hits[0]?.rank ?? -1e9, elapsedMs, metrics,
      hits: hits.map(h => ({ index: h.index, source: h.source, line: h.line, heading: h.heading, score: h.score, rank: h.rank,
        matchedEvidence: c.evidence.flatMap((e, j) => h.source === e.source && h.text.includes(e.quote) ? [j] : []) })) });
  }
}
const summary = {};
for (const method of methods) {
  const all = rows.filter(r => r.method === method);
  const selected = all.filter(r => split === 'all' || r.split === split);
  const positive = selected.filter(r => r.answerable);
  const threshold = calibrate(all.filter(r => r.split === 'dev'));
  const aggregate = subset => Object.fromEntries(ks.map(k => [k, Object.fromEntries(
    ['evidenceRecall','docRecall','precision','hit','mrr','ndcg','judgedDocFraction'].map(m => [m, mean(subset.map(r => r.metrics[k][m]))])
  )]));
  summary[method] = { count: selected.length, answerable: positive.length,
    metrics: aggregate(positive),
    byType: Object.fromEntries([...new Set(positive.map(r => r.type))].map(t => [t, {
      count: positive.filter(r => r.type === t).length,
      metrics: aggregate(positive.filter(r => r.type === t))
    }])),
    abstention: threshold === null ? null : { threshold, ...abstentionStats(selected, threshold) },
    rankingMs: { p50: percentile(selected.map(r => r.elapsedMs), .5), p95: percentile(selected.map(r => r.elapsedMs), .95) }
  };
}
function pairedCI(a, b, metric, k) {
  const left = rows.filter(r => r.method === a && r.answerable && (split === 'all' || r.split === split));
  const right = new Map(rows.filter(r => r.method === b).map(r => [r.id, r]));
  const diffs = left.map(r => r.metrics[k][metric] - right.get(r.id).metrics[k][metric]);
  let seed = 12345;
  const rand = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  const boot = [];
  for (let n = 0; n < 2000; n++) {
    let s = 0; for (let j = 0; j < diffs.length; j++) s += diffs[Math.floor(rand() * diffs.length)];
    boot.push(s / diffs.length);
  }
  return { difference: mean(diffs), ci95: [percentile(boot,.025), percentile(boot,.975)], n: diffs.length };
}
const report = { version: 1, split, stateRoot: corpus.stateRoot, datasetSha: hash(raw),
  corpusSha: hash(JSON.stringify({stateRoot:corpus.stateRoot,dims:corpus.dims,passages:corpus.passages})), vectorsSha: hash(vectorBytes), modelSha: qmeta.modelSha,
  queryRuntime: qmeta.runtime, count: cases.length, summary,
  pairedAppVsLexical: pairedCI('app','lexical','evidenceRecall',5),
  queryEmbeddingMs: { p50: percentile(qmeta.timings,.5), p95: percentile(qmeta.timings,.95) },
  rows: rows.filter(r => split === 'all' || r.split === split),
  caveats: ['初始标注为待人工复核的草稿，未标注文档按不相关处理。',
    '证据召回按引文组计算；文档指标对显示结果按来源去重。',
    '向量由 ONNX CPU 生成，浏览器 WASM 的数值和时延可能不同。',
    '阈值仅在 dev 集选择，样本量小，不能视为生产置信度。'] };
const baselineReport = arg('--baseline') ? JSON.parse(await readFile(arg('--baseline'), 'utf8')) : null;
const dir = here('reports/'); await mkdir(dir, { recursive: true });
const base = 'retrieval-' + split;
await writeFile(new URL(base + '.json', dir), JSON.stringify(report, null, 2));
const fmt = x => x == null ? '—' : x.toFixed(3);
let md = '# 知识库检索评测 · ' + split + '\n\n';
md += '| 方法 | 证据召回@5 | 文档召回@5 | MRR@5 | nDCG@5 | 拒答平衡准确率 | 排序 P95 ms |\n|---|---:|---:|---:|---:|---:|---:|\n';
for (const m of methods) {
  const s = summary[m], v = s.metrics[5];
  md += '| ' + [m,fmt(v.evidenceRecall),fmt(v.docRecall),fmt(v.mrr),fmt(v.ndcg),fmt(s.abstention?.balancedAccuracy),fmt(s.rankingMs.p95)].join(' | ') + ' |\n';
}
md += '\n## 说明\n\n' + report.caveats.map(c => '- ' + c).join('\n') + '\n';
md += '\n## 应用与关键词基线的证据召回差值\n\n' + JSON.stringify(report.pairedAppVsLexical) + '\n';
await writeFile(new URL(base + '.md', dir), md);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const caseIds = [...new Set(report.rows.map(r => r.id))];
const cards = caseIds.map(id => {
  const group = report.rows.filter(r => r.id === id), first = group[0];
  const evidence = first.evidence.map(e => '<li>' + esc(e.source + ' · ' + e.quote) + '</li>').join('');
  const runs = group.map(r => '<h4>' + esc(r.method) + ' · 证据召回@5 ' + fmt(r.metrics[5]?.evidenceRecall) +
    '</h4><ol>' + r.hits.slice(0,5).map(h => '<li>' + esc(h.source + ':' + h.line + ' · ' + h.heading) +
    (h.matchedEvidence.length ? ' ✓' : '') + '</li>').join('') + '</ol>').join('');
  return '<details><summary>' + esc(id + ' · ' + first.type + ' · ' + first.question) +
    '</summary><p>参考答案 ' + esc(first.reference) + '</p><ul>' + evidence + '</ul>' + runs + '</details>';
}).join('');
const table = methods.map(m => {
  const s = summary[m], v = s.metrics[5];
  return '<tr>' + [m,fmt(v.evidenceRecall),fmt(v.docRecall),fmt(v.mrr),fmt(v.ndcg),fmt(s.abstention?.balancedAccuracy)].map(x => '<td>' + esc(x) + '</td>').join('') + '</tr>';
}).join('');
const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>检索评测报告</title><style>body{font:16px system-ui;max-width:1000px;margin:40px auto;padding:0 20px;color:#23352c}table{border-collapse:collapse;width:100%}td,th{padding:10px;border-bottom:1px solid #ccd5cc;text-align:left}details{padding:12px;border-bottom:1px solid #ddd}summary{cursor:pointer}p,li{line-height:1.6}</style><h1>知识库检索评测 · ' + esc(split) + '</h1><table><tr><th>方法</th><th>证据召回@5</th><th>文档召回@5</th><th>MRR@5</th><th>nDCG@5</th><th>拒答平衡准确率</th></tr>' + table + '</table><h2>说明</h2><ul>' + report.caveats.map(c => '<li>' + esc(c) + '</li>').join('') + '</ul><h2>逐题诊断</h2>' + cards + '</html>';
await writeFile(new URL(base + '.html', dir), html);
if (split === 'test') await writeFile(here('../web-wasm/public/evaluation-report.html'), html);
console.log(md);
if (arg('--baseline')) {
  const baseline = baselineReport;
  if (baseline.datasetSha !== report.datasetSha || baseline.corpusSha !== report.corpusSha || baseline.split !== split)
    throw new Error('基线数据集、知识库或划分不一致');
  const tolerance = Number(arg('--max-regression') || 0.03);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error('无效回退阈值');
  const delta = summary.app.metrics[5].evidenceRecall - baseline.summary.app.metrics[5].evidenceRecall;
  console.log('应用证据召回@5 相对基线变化 ' + delta.toFixed(4));
  if (delta < -tolerance) process.exitCode = 1;
}
