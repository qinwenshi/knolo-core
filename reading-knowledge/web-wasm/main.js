import './style.css';
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const form = document.querySelector('#search-form');
const input = document.querySelector('#question');
const submit = document.querySelector('#submit');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
let ready = false;
function search() {
  if (!ready || !input.value.trim()) return;
  submit.disabled = true;
  status.textContent = '正在计算问题向量…';
  worker.postMessage({ type: 'search', question: input.value.trim() });
}
form.addEventListener('submit', event => { event.preventDefault(); search(); });
document.querySelectorAll('[data-query]').forEach(button => button.addEventListener('click', () => {
  input.value = button.dataset.query;
  if (ready) search();
}));
worker.onmessage = ({ data }) => {
  if (data.type === 'status') status.textContent = data.message;
  if (data.type === 'ready') {
    ready = true; submit.disabled = false;
    status.textContent = '模型已加载，可以搜索 · ' + data.count + ' 个段落';
  }
  if (data.type === 'results') {
    submit.disabled = false;
    status.textContent = '找到 ' + data.items.length + ' 个相关段落 · ' + data.ms + ' ms';
    results.replaceChildren();
    for (const [i, item] of data.items.entries()) {
      const article = document.createElement('article');
      const meta = document.createElement('div'); meta.className = 'meta';
      meta.textContent = String(i + 1).padStart(2, '0') + '  /  ' + item.source + ':' + item.line + '  ·  ' + item.score.toFixed(3);
      const title = document.createElement('h2'); title.textContent = item.heading || item.source;
      const clean = item.text
        .replace(/^---[\s\S]*?\n---\s*/u, '')
        .replace(/```[\s\S]*?```/gu, '')
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/gu, '$2')
        .replace(/\[\[([^\]]+)\]\]/gu, '$1')
        .replace(/^#{1,6}\s+/gmu, '').replace(/\*\*/gu, '').trim();
      const body = document.createElement('pre');
      body.textContent = clean.length > 600 ? clean.slice(0, 600) + '…' : clean;
      article.append(meta, title, body);
      if (clean.length > 600) {
        const details = document.createElement('details');
        const summary = document.createElement('summary'); summary.textContent = '展开完整段落';
        const full = document.createElement('pre'); full.textContent = clean;
        details.append(summary, full); article.append(details);
      }
      results.append(article);
    }
  }
  if (data.type === 'error') {
    status.textContent = '错误 · ' + data.message;
    submit.disabled = !ready;
  }
};
worker.onerror = event => { status.textContent = '模型加载失败 · ' + event.message; };
