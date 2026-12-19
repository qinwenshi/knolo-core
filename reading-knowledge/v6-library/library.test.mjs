import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { createKarSession } from '@knolo/core/kar';
import { loadLibrary, loadVectors, rankLibrary, traceSelection } from './library.mjs';

const lib = loadLibrary();

test('全库每个段落均可回溯至原始 V5 文档', () => {
  const original = mountKnowledgeImageV5(readFileSync(new URL('../dist/knowledge.v5', import.meta.url)));
  assert.equal(original.stateRoot, lib.manifest.originalStateRoot);
  const parents = new Map(original.objects.map(o => [o.id, new TextDecoder().decode(o.bytes)]));
  let count = 0;
  for (const shard of lib.shards) {
    const text = parents.get(shard.originObjectId);
    assert.equal(typeof text, 'string');
    const image = mountKnowledgeImageV5(Buffer.from(shard.image, 'base64'));
    assert.equal(image.stateRoot, shard.stateRoot);
    const objects = new Map(image.objects.map(o => [o.id, o]));
    let covered = 0;
    for (const p of shard.passages) {
      assert.doesNotMatch(text.slice(covered, p.start), /\S/u);
      covered = Math.max(covered, p.end);
      assert.equal(p.text, text.slice(p.start, p.end));
      assert.equal(new TextDecoder().decode(objects.get(p.objectId).bytes), p.text);
      count++;
    }
    assert.doesNotMatch(text.slice(covered), /\S/u);
    assert.doesNotThrow(() => createKarSession({ image: image.bytes, graph: shard.graph }));
  }
  assert.equal(count, lib.manifest.passages);
  assert.equal(lib.shards.length, lib.manifest.documents);
});

test('跨文档查询执行 KAR 和 Cortex 回放', async () => {
  const hits = rankLibrary(lib, { question: '王兴的产品思维是什么', k: 5 });
  assert.ok(hits.length > 0);
  const traces = await traceSelection('王兴的产品思维是什么', hits);
  assert.ok(traces.length > 0);
  for (const t of traces) {
    assert.equal(t.karStatus, 'SATISFIED');
    assert.equal(t.verification.ok, true);
    assert.equal(t.trace.answer.status, 'ANSWERED');
  }
});

test('无匹配时返回空结果', () => {
  assert.deepEqual(rankLibrary(lib, { question: 'zzzzzzzzqqqqqqqq' }), []);
});

test('语义与混合排序复用现有向量', () => {
  const vectors = loadVectors(lib.manifest);
  const dims = lib.manifest.dims;
  const queryVector = vectors.subarray(0, dims);
  for (const mode of ['semantic', 'hybrid']) {
    const hits = rankLibrary(lib, { question: '历史类比', mode, vectors, queryVector });
    assert.ok(hits.length > 0);
    assert.ok(hits.every(h => Number.isFinite(h.score)));
  }
});

test('跨文档链接可定位到原文引用', () => {
  const documents = new Map(lib.shards.map(s => [s.docId, s]));
  assert.equal(lib.links.mentions.length, lib.manifest.explicitMentions);
  for (const link of lib.links.mentions) {
    assert.ok(documents.has(link.to));
    const shard = documents.get(link.from);
    assert.ok(shard);
    const passage = shard.passages.find(p => p.start <= link.start && p.end >= link.end);
    if (passage) assert.ok(passage.text.slice(link.start - passage.start, link.end - passage.start).startsWith('[['));
  }
});
