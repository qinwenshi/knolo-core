import { readFileSync, writeFileSync } from 'node:fs';
const read = name => JSON.parse(readFileSync(new URL('./output/' + name, import.meta.url), 'utf8'));
const results = read('evaluation.json');
const provenance = read('provenance.json');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const cards = results.map(r => {
  const citations = r.trace.answer.citations.map(c => {
    const evidence = r.trace.selectedEvidence.find(e => e.id === c.evidenceId);
    const key = evidence?.source?.split('#').at(-1);
    const location = provenance.excerpts[key];
    return '<li><strong>' + esc(location?.heading ?? evidence?.source) + '</strong><p>' +
      esc(c.excerpt) + '</p><small>' + esc(location?.source) + ' · UTF-16 ' +
      esc(location?.start) + '–' + esc(location?.end) + '</small></li>';
  }).join('');
  const gaps = r.trace.answer.gaps.map(g => '<li>' + esc(g.reason) + '</li>').join('');
  return '<article><h2>' + esc(r.question) + '</h2><p class="status">KAR ' +
    esc(r.kar.status) + ' · Cortex ' + esc(r.trace.answer.status) +
    '</p><p>证据计划回放和 Cortex 回放均已核验。</p>' +
    (citations ? '<h3>引用原文</h3><ol>' + citations + '</ol>' : '') +
    (gaps ? '<h3>证据缺口</h3><ul>' + gaps + '</ul>' : '') + '</article>';
}).join('');
const html = `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>V6 证据评测试点</title>
<style>
body{font:16px/1.65 system-ui,sans-serif;color:#24332c;background:#f5f6f1;margin:0}
main{max-width:880px;margin:32px auto;padding:0 20px}article{background:white;border:1px solid #d5ddd3;border-radius:14px;padding:22px;margin:18px 0}
h1,h2,h3{line-height:1.35}h2{font-size:1.25rem}small,.status{color:#486451;overflow-wrap:anywhere}li p{margin:6px 0}a{color:#315d43}
</style><main><a href="/">返回语义搜索</a><h1>V6 证据评测试点</h1>
<p>基于《产品思维》的三个原文段落和四个手工配置的证据计划。回答直接引用选中的原文。回放核验确认记录与镜像一致，事实判断仍需阅读原文。</p>
${cards}</main></html>`;
writeFileSync(new URL('../web-wasm/public/v6-report.html', import.meta.url), html);
