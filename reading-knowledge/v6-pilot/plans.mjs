import { cegNodeId } from '@knolo/core/kar/authoring';

export const cases = [
  { id: 'value', question: '王兴如何看待产品的用户价值和易用性？',
    support: ['user-value'], qualification: ['usability-boundary'], expected: 'SATISFIED' },
  { id: 'repeat', question: '王兴为什么强调产品不贰过？',
    support: ['avoid-repeat'], qualification: [], expected: 'SATISFIED' },
  { id: 'missing', question: '王兴是否用量化实验验证了这个产品原则？',
    support: ['quantitative-experiment'], qualification: [], expected: 'UNSATISFIED_EVIDENCE_REQUIREMENTS' },
  { id: 'opposition', question: '有哪些证据表明王兴反对有用优先？',
    support: ['user-value'], qualification: [], opposition: ['counterexample'], expected: 'UNSATISFIED_EVIDENCE_REQUIREMENTS' },
];

export function makePlan(spec) {
  const opposition = spec.opposition ?? [];
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: cegNodeId('wang-product') }] },
    frontierMap: { supports: 'F_S', qualifies: 'F_Q', applies: 'F_S', opposes: 'F_O' },
    depth: 2, cardinalityBound: 8, coverageMode: 'requirements',
    requirements: { F_S: spec.support, F_O: opposition, F_Q: spec.qualification, F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: opposition.length ? '1' : '0', F_Q: spec.qualification.length ? '1' : '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover', asOf: '2026-12-19', minAuthority: null,
    bounds: { maxAnchorNodes: 8, maxClosureNodes: 32, maxClosureEdges: 32, maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4, maxEvidenceBindings: 8, maxCoverVisits: 1000 },
    lexical: null,
  };
}
