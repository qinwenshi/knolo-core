const form = document.querySelector('#form');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
form.addEventListener('submit', async event => {
  event.preventDefault();
  results.replaceChildren();
  status.textContent = '正在检索并核验段落归属…';
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch('/api/v6/query', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: document.querySelector('#question').value,
        mode: document.querySelector('#mode').value }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    status.textContent = data.passages.length
      ? '已核验 ' + data.documentsVerified + ' 篇文档的段落归属'
      : '没有匹配段落';
    for (const p of data.passages) {
      const card = document.createElement('article');
      const title = document.createElement('strong');
      title.textContent = p.source + ':' + p.line;
      const heading = document.createElement('p');
      heading.textContent = p.heading;
      const text = document.createElement('pre');
      text.textContent = p.text;
      const location = document.createElement('small');
      location.textContent = '原文位置 UTF-16 ' + p.start + '–' + p.end;
      card.append(title, heading, text, location);
      const links = data.related?.[p.source] ?? [];
      if (links.length) {
        const related = document.createElement('p');
        related.textContent = '显式链接关联文档 · ' + links.map(x => x.split('/').at(-1).replace(/\.md$/u, '')).join('、');
        card.append(related);
      }
      results.append(card);
    }
  } catch (error) {
    status.textContent = error.message || '查询失败';
  } finally {
    button.disabled = false;
  }
});
