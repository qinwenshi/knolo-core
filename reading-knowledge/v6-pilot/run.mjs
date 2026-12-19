import { writeFileSync } from 'node:fs';
import { cases } from './plans.mjs';
import { loadPilot, runCase, searchPilot } from './runtime.mjs';

const pilot = loadPilot();
const input = process.argv[2];
const spec = cases.find(c => c.id === input || c.question === input);
if (input && !spec) {
  const { trace, verification } = await searchPilot(pilot, input);
  console.log('相关段落检索，尚未配置此问题的证据计划。');
  for (const e of trace.selectedEvidence) console.log('\n' + e.source + '\n' + e.excerpt);
  console.log('\n回放核验', verification.ok);
} else {
  const results = [];
  for (const c of spec ? [spec] : cases) {
    const r = await runCase(pilot, c);
    if (r.kar.status !== c.expected || !r.karVerification.ok || !r.cortexVerification.ok)
      throw new Error('评测失败 ' + c.id);
    results.push({ id: c.id, question: c.question, ...r });
    console.log('\n' + c.id + ' · ' + c.question);
    console.log('KAR', r.kar.status, 'Cortex', r.trace.answer.status, '核验', r.cortexVerification.ok);
    if (r.trace.answer.text) console.log(r.trace.answer.text);
    if (r.trace.answer.gaps.length) console.log('缺口', r.trace.answer.gaps);
  }
  if (!spec) {
    writeFileSync(new URL('./output/evaluation.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
    await import('./report.mjs');
    console.log('\n评测结果已写入 v6-pilot/output/evaluation.json 和 web-wasm/public/v6-report.html');
  }
}
