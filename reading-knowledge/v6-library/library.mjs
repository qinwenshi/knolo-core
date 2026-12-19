import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createKarSession, evaluateKar, verifyKar } from '@knolo/core/kar';
import { cegNodeId } from '@knolo/core/kar/authoring';
import { createCortexSession, askCortex, verifyCortexAnswer } from '@knolo/core/cortex';
import { createLexicalIndex, rankPassages } from '../retrieval.mjs';

const generated = name => new URL('./generated/' + name, import.meta.url);
const dist = name => new URL('../dist/' + name, import.meta.url);
export const sha = data => createHash('sha256').update(data).digest('hex');

export function loadLibrary() {
  if (!existsSync(generated('manifest.json'))) throw new Error('请先运行 node reading-knowledge/v6-library/build.mjs');
  const manifest = JSON.parse(readFileSync(generated('manifest.json'), 'utf8'));
  const data = readFileSync(generated('library.jsonl'));
  if (sha(data) !== manifest.librarySha256 ||
      sha(readFileSync(dist('semantic-index.json'))) !== manifest.semanticIndexSha256 ||
      sha(readFileSync(dist('knowledge.v5'))) !== manifest.originalImageSha256)
    throw new Error('全库索引已过期，请重新运行 build.mjs');
  const linksBytes = readFileSync(generated('links.json'));
  if (sha(linksBytes) !== manifest.linksSha256) throw new Error('文档链接索引已过期');
  const links = JSON.parse(linksBytes);
  const adjacency = new Map();
  for (const { from, to } of links.mentions) {
    if (from === to) continue;
    if (!adjacency.has(from)) adjacency.set(from, new Set());
    if (!adjacency.has(to)) adjacency.set(to, new Set());
    adjacency.get(from).add(to);
    adjacency.get(to).add(from);
  }
  const shards = data.toString('utf8').trim().split('\n').map(JSON.parse);
  const passages = shards.flatMap(shard => shard.passages.map(p => ({
    ...p, source: shard.docId, heading: shard.docId.split('/').at(-1) + ' ' + p.heading, shard,
  }))).sort((a, b) => a.vectorIndex - b.vectorIndex);
  if (shards.length !== manifest.documents || passages.length !== manifest.passages)
    throw new Error('全库清单数量不匹配');
  return { manifest, shards, passages, links, adjacency, lexicalIndex: createLexicalIndex(passages) };
}

export function loadVectors(manifest) {
  const bytes = readFileSync(dist('semantic-vectors.f32'));
  if (sha(bytes) !== manifest.vectorsSha256 || bytes.length !== manifest.passages * manifest.dims * 4)
    throw new Error('语义向量与全库索引不匹配');
  const values = new Float32Array(bytes.length / 4);
  for (let i = 0; i < values.length; i++) values[i] = bytes.readFloatLE(i * 4);
  return values;
}

export function rankLibrary(lib, { question, mode = 'lexical', queryVector, vectors, k = 5 }) {
  if (!question.trim()) return [];
  if (!['lexical', 'semantic', 'hybrid'].includes(mode)) throw new Error('未知检索方式');
  if (!Number.isInteger(k) || k < 1 || k > 8) throw new Error('k 必须为 1 到 8');
  const { passages, manifest } = lib;
  const subject = question.match(/^([\p{Script=Han}a-z0-9]{2,8})的(.+)$/u)?.[1];
  const ownPage = p => subject && p.source.split('/').at(-1)?.replace(/\.md$/iu, '') === subject;
  if (mode !== 'lexical' && (!queryVector || queryVector.length !== manifest.dims ||
      !vectors || vectors.length !== manifest.dims * passages.length)) throw new Error('缺少匹配的语义向量');
  const lexical = mode === 'semantic' ? [] : rankPassages({ passages, question, method: 'lexical',
    lexicalIndex: lib.lexicalIndex });
  let semantic = [];
  if (mode !== 'lexical') {
    semantic = passages.map((p, index) => {
      let score = 0;
      for (let j = 0; j < manifest.dims; j++) score += queryVector[j] * vectors[p.vectorIndex * manifest.dims + j];
      return { index, score: score + (ownPage(p) ? 0.12 : 0) };
    }).sort((a, b) => b.score - a.score || a.index - b.index);
  }
  let ranked;
  if (mode === 'lexical') ranked = lexical.map(p => ({ index: p.index, score: p.rank }));
  else if (mode === 'semantic') ranked = semantic;
  else {
    const scores = new Map();
    for (const list of [lexical, semantic]) list.slice(0, 100).forEach((p, rank) =>
      scores.set(p.index, (scores.get(p.index) || 0) + 1 / (61 + rank)));
    ranked = [...scores].map(([index, score]) => ({ index, score: score + (ownPage(passages[index]) ? 0.004 : 0) }))
      .sort((a, b) => b.score - a.score || a.index - b.index);
  }
  const selected = [], counts = new Map();
  for (const { index, score } of ranked) {
    const p = passages[index];
    if ((counts.get(p.source) || 0) >= 2) continue;
    if (selected.some(q => q.source === p.source &&
      Math.min(q.end, p.end) - Math.max(q.start, p.start) > 0.6 * Math.min(q.end - q.start, p.end - p.start))) continue;
    selected.push({ ...p, score });
    counts.set(p.source, (counts.get(p.source) || 0) + 1);
    if (selected.length === k) break;
  }
  return selected;
}

function locationPlan(shard, keys) {
  const n = shard.passages.length;
  return {
    version: 1, anchor: { mode: 'supplied', witness: [{ nodeId: cegNodeId('document') }] },
    frontierMap: { contains: 'F_S' }, depth: 1, cardinalityBound: keys.length, coverageMode: 'requirements',
    requirements: { F_S: keys, F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover', asOf: '2026-12-19', minAuthority: null,
    bounds: { maxAnchorNodes: 1, maxClosureNodes: n + 1, maxClosureEdges: n,
      maxFrontierEvidence: n, maxRequirementsPerFrontier: keys.length,
      maxEvidenceBindings: n, maxCoverVisits: 10000 }, lexical: null,
  };
}

export async function traceSelection(question, selected) {
  const groups = new Map();
  for (const p of selected) {
    if (!groups.has(p.shard)) groups.set(p.shard, []);
    groups.get(p.shard).push(p);
  }
  const traces = [];
  for (const [shard, hits] of groups) {
    const image = Buffer.from(shard.image, 'base64'), graph = shard.graph;
    const plan = locationPlan(shard, hits.map(p => p.key));
    const kar = evaluateKar(createKarSession({ image, graph }), { plan, proposition: question });
    const karVerification = verifyKar({ image, graph, plan, proposition: question, result: kar });
    if (kar.status !== 'SATISFIED' || !karVerification.ok) throw new Error('段落归属核验失败 ' + shard.docId);
    const retriever = () => ({ hits: hits.map(p => ({ id: p.objectId, score: p.score })) });
    const model = {
      synthesizeAnswer({ evidence }) {
        return { text: evidence.map(e => e.excerpt).join('\n\n'),
          claims: evidence.map(e => ({ text: e.excerpt, evidenceIds: [e.id] })),
          citations: evidence.map(e => ({ evidenceId: e.id })) };
      },
    };
    const session = await createCortexSession({ image, graph, plan, retriever, model,
      policy: { maxCandidatesPerRound: hits.length, maxEvidenceInAnswer: hits.length, maxRounds: 1 } });
    const trace = await askCortex(session, { question, mode: 'prove_or_abstain' });
    const verification = await verifyCortexAnswer({ image, graph, question, result: trace, retriever });
    if (!verification.ok) throw new Error('Cortex 回放失败 ' + shard.docId);
    traces.push({ document: shard.docId, plan, karStatus: kar.status, karVerification, trace, verification });
  }
  return traces;
}
