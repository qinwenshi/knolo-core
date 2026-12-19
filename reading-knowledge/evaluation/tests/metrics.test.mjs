import test from 'node:test';
import assert from 'node:assert/strict';
import { retrievalMetrics, calibrate, abstentionStats, percentile } from '../metrics.mjs';
test('graded document ranking and evidence coverage', () => {
  const e = [{source:'a',quote:'one',grade:3},{source:'b',quote:'two',grade:2}];
  const m = retrievalMetrics([{source:'x',text:'x'},{source:'a',text:'one'}], e, 2);
  assert.equal(m.evidenceRecall, 0.5);
  assert.equal(m.docRecall, 0.5);
  assert.equal(m.mrr, 0.5);
  assert.ok(m.ndcg > 0 && m.ndcg < 1);
  assert.equal(retrievalMetrics([], e, 3).ndcg, 0);
  assert.equal(retrievalMetrics([], [], 3), null);
});
test('duplicates do not inflate document recall', () => {
  const m = retrievalMetrics([{source:'a',text:'one'},{source:'a',text:'one'}], [{source:'a',quote:'one',grade:3}], 2);
  assert.equal(m.docRecall, 1); assert.equal(m.ndcg, 1);
});
test('threshold uses development labels', () => {
  const rows = [{answerable:true,confidence:0.8},{answerable:false,confidence:0.2}];
  assert.equal(calibrate(rows), 0.5);
  assert.equal(abstentionStats(rows, 0.5).balancedAccuracy, 1);
  assert.equal(percentile([1,2,3,4], 0.95), 4);
});
