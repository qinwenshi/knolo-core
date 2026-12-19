export function retrievalMetrics(hits, evidence, k) {
  if (!evidence.length) return null;
  const top = hits.slice(0, k);
  const matched = e => top.some(p => p.source === e.source && p.text.includes(e.quote));
  const evidenceRecall = evidence.filter(matched).length / evidence.length;
  // Document-level judgments, deduplicated in the displayed passage order.
  const grades = new Map();
  for (const e of evidence) grades.set(e.source, Math.max(grades.get(e.source) || 0, e.grade));
  const docs = [...new Set(top.map(p => p.source))];
  const rel = docs.map(d => grades.get(d) || 0);
  const first = rel.findIndex(g => g > 0);
  const dcg = a => a.reduce((s, g, i) => s + (2 ** g - 1) / Math.log2(i + 2), 0);
  const ideal = [...grades.values()].sort((a, b) => b - a).slice(0, k);
  return {
    evidenceRecall,
    docRecall: rel.filter(g => g > 0).length / grades.size,
    precision: rel.filter(g => g > 0).length / k,
    hit: first < 0 ? 0 : 1,
    mrr: first < 0 ? 0 : 1 / (first + 1),
    ndcg: dcg(rel) / dcg(ideal),
    judgedDocFraction: docs.length ? rel.filter(g => g > 0).length / docs.length : 0
  };
}
export function mean(values) {
  return values.length ? values.reduce((s, x) => s + x, 0) / values.length : null;
}
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}
export function abstentionStats(rows, threshold) {
  const tp = rows.filter(r => r.answerable && r.confidence >= threshold).length;
  const fn = rows.filter(r => r.answerable && r.confidence < threshold).length;
  const fp = rows.filter(r => !r.answerable && r.confidence >= threshold).length;
  const tn = rows.filter(r => !r.answerable && r.confidence < threshold).length;
  return { tp, fn, fp, tn, answerableCoverage: tp + fn ? tp / (tp + fn) : null,
    unanswerableRejection: tn + fp ? tn / (tn + fp) : null,
    balancedAccuracy: tp + fn && tn + fp ? (tp / (tp + fn) + tn / (tn + fp)) / 2 : null };
}
export function calibrate(rows) {
  const scores = [...new Set(rows.map(r => r.confidence))].sort((a, b) => a - b);
  if (!rows.some(r => r.answerable) || !rows.some(r => !r.answerable)) return null;
  const candidates = [scores[0], ...scores.slice(1).map((v, i) => (v + scores[i]) / 2), scores.at(-1) + 1e-9];
  return candidates.map(threshold => ({ threshold, ...abstentionStats(rows, threshold) }))
    .sort((a, b) => b.balancedAccuracy - a.balancedAccuracy || b.threshold - a.threshold)[0].threshold;
}
