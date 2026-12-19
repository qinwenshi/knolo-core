import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { mountPack } from '../packages/core/dist/index.js';

const question = process.argv.slice(2).join(' ').trim();
if (!question) {
  console.error('用法：node search.mjs "亚马逊的组织管理"');
  process.exit(1);
}
const packPath = fileURLToPath(new URL('./dist/knowledge.knolo', import.meta.url));
const pack = await mountPack({ src: await readFile(packPath) });

// Character pairs allow matching Chinese words without whitespace.
function terms(text) {
  const result = new Set();
  for (const match of text.normalize('NFKC').toLowerCase().matchAll(/\p{Script=Han}+|[a-z0-9]+/gu)) {
    const chars = [...match[0]];
    if (/^\p{Script=Han}/u.test(match[0]) && chars.length > 1) {
      for (let i = 0; i < chars.length - 1; i++) result.add(chars[i] + chars[i + 1]);
    } else result.add(match[0]);
  }
  return result;
}

const passages = [];
for (let i = 0; i < pack.blocks.length; i++) {
  const text = pack.blocks[i];
  // Keep line numbers and section headings so results can be located in the notes.
  const lines = text.split(/\r?\n/u);
  const headings = [];
  let heading = '';
  for (let n = 0; n < lines.length; n++) {
    const match = lines[n].match(/^(#{1,6})\s+(.+)/u);
    if (match) {
      headings.length = match[1].length - 1;
      headings[match[1].length - 1] = match[2];
      heading = headings.filter(Boolean).join(' / ');
    }
    if (!lines[n].trim() || /^\s*#{1,6}\s/u.test(lines[n])) continue;
    // Skip YAML front matter and standalone cross-reference lists.
    if (lines[0]?.trim() === '---' && n <= lines.findIndex((line, j) => j > 0 && line.trim() === '---')) continue;
    if (/^\s*[-*]?\s*\[\[[^\]]+\]\]\s*(?:[·、→]|—|$)/u.test(lines[n])) continue;
    for (let start = 0; start < lines[n].length; start += 500) {
      const body = lines[n].slice(start, start + 650);
      passages.push({ source: pack.docIds?.[i] ?? String(i), line: n + 1, heading, body,
        terms: terms(heading + ' ' + body) });
    }
  }
}
// For a query of the form “对象的主题”, require the named subject in the
// passage or its heading. This prevents generic topic words dominating results.
const subjectMatch = question.normalize('NFKC').toLowerCase().match(/^([\p{Script=Han}a-z0-9]{2,8})的(.+)$/u);
const subject = subjectMatch?.[1];
const queryTerms = terms(question);
const groups = question.normalize('NFKC').toLowerCase().split(/[的与和及，。？?\s]+/u).filter(Boolean);
const frequency = new Map([...queryTerms].map(t => [t, 0]));
for (const passage of passages) {
  for (const t of queryTerms) if (passage.terms.has(t)) frequency.set(t, frequency.get(t) + 1);
}
const eligible = subject
  ? passages.filter(p => (p.heading + ' ' + p.body).normalize('NFKC').toLowerCase().includes(subject))
  : passages;
const ranked = eligible.map(p => {
  let score = 0;
  const title = p.source.split('/').at(-1)?.replace(/\.md$/iu, '').normalize('NFKC').toLowerCase();
  if (subject && title === subject) {
    score += 25;
    if (/方法论|思路|思维|原则/u.test(subjectMatch[2]) &&
        /核心信念|系统思考|产品观|方法论|原则|思维/u.test(p.heading)) score += 20;
    if (/方法论|思路|思维|原则/u.test(subjectMatch[2]) && /核心信念/u.test(p.heading)) score += 15;
  }
  for (const t of queryTerms) {
    if (p.terms.has(t)) score += Math.log(1 + (passages.length + 1) / (1 + frequency.get(t)));
  }
  const context = (p.heading + ' ' + p.body).normalize('NFKC').toLowerCase();
  const section = p.heading.split(' / ').slice(-2).join(' ').normalize('NFKC').toLowerCase();
  for (const t of queryTerms) if (section.includes(t)) score += 3;
  for (const group of groups) {
    if (context.includes(group)) score += 8;
  }
  return { ...p, score };
}).filter(p => p.score > 0).sort((a, b) => b.score - a.score);
const seen = new Set();
let count = 0;
for (const p of ranked) {
  const key = p.source + ':' + p.line;
  if (seen.has(key)) continue;
  seen.add(key);
  console.log(`\n${++count}. ${p.source}:${p.line}  [${p.score.toFixed(2)}]\n   ${p.heading}\n   ${p.body.trim()}`);
  if (count === 5) break;
}
if (!count) {
  console.log(subject && !eligible.length
    ? `当前知识库没有包含“${subject}”的摘抄段落。请检查是否已导入相关资料。`
    : '没有找到匹配的摘抄。');
}
