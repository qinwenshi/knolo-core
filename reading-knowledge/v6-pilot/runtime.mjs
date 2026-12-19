import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { createKarSession, evaluateKar, verifyKar } from '@knolo/core/kar';
import { createCortexSession, askCortex, verifyCortexAnswer } from '@knolo/core/cortex';
import { makePlan } from './plans.mjs';

const output = new URL('./output/', import.meta.url);
const readJson = name => JSON.parse(readFileSync(new URL(name, output), 'utf8'));

function grams(value) {
  const parts = value.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9]+/gu) ?? [];
  const terms = new Set();
  for (const part of parts) {
    if (/^[a-z0-9]+$/u.test(part) || part.length === 1) terms.add(part);
    else for (let i = 0; i < part.length - 1; i++) terms.add(part.slice(i, i + 2));
  }
  return terms;
}

export function loadPilot() {
  const image = readFileSync(new URL('knowledge.v5', output));
  const graph = readJson('knowledge.kar.json');
  const provenance = readJson('provenance.json');
  const mounted = mountKnowledgeImageV5(image);
  const docs = mounted.objects.filter(o => o.kind === 'chunk').map(o => ({
    id: o.id, source: o.meta.source,
    terms: grams(o.meta.heading + ' ' + new TextDecoder().decode(o.bytes)),
  }));
  const karSession = createKarSession({ image, graph });
  // A small deterministic Chinese bigram retriever for this pilot.
  const retriever = ({ query, limit }) => {
    const queryTerms = grams(query);
    const hits = docs.map(doc => ({
      id: doc.id, score: [...queryTerms].filter(term => doc.terms.has(term)).length,
    })).filter(hit => hit.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, 'en')).slice(0, limit);
    return { hits };
  };
  return { image, graph, provenance, karSession, retriever };
}

export async function runCase(pilot, spec) {
  const { image, graph, karSession, retriever } = pilot;
  const plan = makePlan(spec);
  const proposition = spec.question;
  const kar = evaluateKar(karSession, { plan, proposition });
  const karVerification = verifyKar({ image, graph, plan, proposition, result: kar });
  const allowedSources = new Set(kar.selectedEvidence.map(e => e.source));
  const model = {
    // Extractive adapter. Only passages selected by KAR may be quoted.
    synthesizeAnswer({ evidence }) {
      if (kar.status !== 'SATISFIED') return {
        text: '', claims: [], citations: [],
        gaps: [{ subquestion: proposition, reason: 'required-evidence-missing' }],
      };
      const selected = evidence.filter(e => allowedSources.has(e.source));
      const missing = [...allowedSources].filter(source => !selected.some(e => e.source === source));
      if (missing.length) return {
        text: '', claims: [], citations: [],
        gaps: [{ subquestion: proposition, reason: 'selected-evidence-not-retrieved' }],
      };
      return {
        text: selected.map(e => e.excerpt).join('\n\n'),
        claims: selected.map(e => ({ text: e.excerpt, evidenceIds: [e.id] })),
        citations: selected.map(e => ({ evidenceId: e.id })),
      };
    },
  };
  const session = await createCortexSession({ image, graph, plan, retriever, model,
    policy: { maxCandidatesPerRound: 8, maxEvidenceInAnswer: 8, maxRounds: 1 } });
  const trace = await askCortex(session, { question: proposition, mode: 'prove_or_abstain' });
  const cortexVerification = await verifyCortexAnswer({ image, graph, question: proposition, result: trace, retriever });
  return { plan, kar, karVerification, trace, cortexVerification };
}

export async function searchPilot(pilot, question) {
  const { image, graph, retriever } = pilot;
  const session = await createCortexSession({ image, graph, retriever });
  const trace = await askCortex(session, { question, mode: 'find_relevant' });
  const verification = await verifyCortexAnswer({ image, graph, question, result: trace, retriever });
  return { trace, verification };
}
