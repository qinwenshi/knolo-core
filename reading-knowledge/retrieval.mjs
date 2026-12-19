// Shared by the browser and evaluation runner.
function tokens(text) {
  const out = [];
  for (const match of text.normalize('NFKC').toLowerCase().matchAll(/\p{Script=Han}+|[a-z0-9]+/gu)) {
    const chars = [...match[0]];
    if (/^\p{Script=Han}/u.test(match[0]) && chars.length > 1) {
      for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
    } else out.push(match[0]);
  }
  return out;
}
export function createLexicalIndex(passages) {
  const df = new Map();
  const docs = passages.map(p => {
    const ts = tokens(p.heading + ' ' + p.text);
    const tf = new Map();
    for (const t of ts) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    return { tf, len: ts.length };
  });
  return { docs, df, avg: docs.reduce((s, d) => s + d.len, 0) / (docs.length || 1) || 1 };
}
function lexicalScores(index, question) {
  const ts = [...new Set(tokens(question))], n = index.docs.length;
  return index.docs.map(d => {
    let score = 0;
    for (const t of ts) {
      const f = d.tf.get(t) || 0, df = index.df.get(t) || 0;
      if (f) score += Math.log(1 + (n - df + 0.5) / (df + 0.5)) *
        f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.len / index.avg));
    }
    return score;
  });
}
export function rankPassages({ passages, vectors, dims, queryVector, question, method = 'app', lexicalIndex }) {
  const subject = question.match(/^([\p{Script=Han}a-z0-9]{2,8})的(.+)$/u)?.[1];
  const semantic = passages.map((p, i) => {
    let s = 0;
    if (queryVector) for (let j = 0; j < dims; j++) s += queryVector[j] * vectors[i * dims + j];
    return s;
  });
  const lex = method === 'lexical' || method === 'hybrid'
    ? lexicalScores(lexicalIndex || createLexicalIndex(passages), question) : null;
  const order = scores => scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s || a.i - b.i);
  let scores = semantic;
  if (method === 'lexical') scores = lex;
  if (method === 'hybrid') {
    scores = passages.map(() => 0);
    for (const list of [order(semantic), order(lex).filter(x => x.s > 0)]) {
      list.slice(0, 100).forEach(({ i }, rank) => { scores[i] += 1 / (60 + rank + 1); });
    }
  }
  return order(scores).filter(x => method !== 'lexical' || x.s > 0).map(({ i, s }) => {
    const p = passages[i], title = p.source.split('/').at(-1)?.replace(/\.md$/iu, '');
    const bonus = method === 'app' && subject && title === subject ? 0.12 : 0;
    return { ...p, index: i, score: s, rank: s + bonus };
  }).sort((a, b) => b.rank - a.rank || a.index - b.index);
}
// Same display-level overlap suppression as the browser.
export function selectPassages(ranked, k) {
  const selected = [];
  for (const p of ranked) {
    if (selected.some(q => q.source === p.source && Math.abs(q.line - p.line) < 5)) continue;
    selected.push(p);
    if (selected.length === k) break;
  }
  return selected;
}
