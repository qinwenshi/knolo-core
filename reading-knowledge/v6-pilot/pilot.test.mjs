import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource } from '@knolo/core/kar/authoring';
import { cases } from './plans.mjs';
import { loadPilot, runCase, searchPilot } from './runtime.mjs';

const pilot = loadPilot();
const readJson = name => JSON.parse(readFileSync(new URL('./output/' + name, import.meta.url), 'utf8'));

test('试点段落可逐字定位到原始 V5 笔记', () => {
  const original = mountKnowledgeImageV5(readFileSync(new URL('../dist/knowledge.v5', import.meta.url)));
  assert.equal(original.stateRoot, pilot.provenance.originalStateRoot);
  const parent = original.objects.find(o => o.id === pilot.provenance.originalObjectId);
  assert.ok(parent);
  const text = new TextDecoder().decode(parent.bytes);
  const excerpts = mountKnowledgeImageV5(pilot.image).objects;
  for (const item of Object.values(pilot.provenance.excerpts)) {
    const excerpt = excerpts.find(o => o.id === item.objectId);
    assert.ok(excerpt);
    assert.equal(new TextDecoder().decode(excerpt.bytes), text.slice(item.start, item.end));
  }
});

test('证据图可从作者源和试点镜像重建', () => {
  const compiled = compileCegSource({ source: readJson('knowledge.ceg.json'), image: pilot.image });
  assert.equal(compiled.ok, true);
  assert.deepEqual(compiled.sidecar, pilot.graph);
});

for (const spec of cases) {
  test('V6 计划与 Cortex 回放 · ' + spec.id, async () => {
    const result = await runCase(pilot, spec);
    assert.equal(result.kar.status, spec.expected);
    assert.equal(result.karVerification.ok, true);
    assert.equal(result.cortexVerification.ok, true);
    if (spec.expected === 'SATISFIED') {
      assert.equal(result.trace.answer.status, 'ANSWERED');
      assert.ok(result.trace.answer.citations.length > 0);
      for (const citation of result.trace.answer.citations) {
        const evidence = result.trace.selectedEvidence.find(e => e.id === citation.evidenceId);
        assert.ok(evidence);
        assert.equal(citation.excerpt, evidence.excerpt);
        assert.ok(result.kar.selectedEvidence.some(e => e.source === evidence.source));
      }
    } else {
      assert.equal(result.trace.answer.status, 'PARTIAL');
      assert.equal(result.trace.answer.text, '');
      assert.ok(result.trace.answer.gaps.length > 0);
    }
  });
}

test('未配置计划的问题仅返回检索结果', async () => {
  const { trace, verification } = await searchPilot(pilot, '王兴如何避免重复受挫');
  assert.equal(verification.ok, true);
  assert.ok(trace.selectedEvidence.length > 0);
  assert.equal(trace.karEvaluations, undefined);
  assert.equal(trace.answer.text, '');
});
