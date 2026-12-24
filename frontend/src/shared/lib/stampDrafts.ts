export type StampDraftKind = 'single' | 'group' | 'uncertain';

export function classifyStampDraft(attributes?: Record<string, unknown>): StampDraftKind {
  const candidate = attributes?.candidate_metadata;
  const type = candidate && typeof candidate === 'object' && 'type' in candidate ? candidate.type : undefined;
  if (type === 'single') return 'single';
  if (type === 'pair' || type === 'block' || type === 'sheet') return 'group';
  return 'uncertain';
}

export function summarizeStampDrafts(rows: { attributes?: Record<string, unknown> }[]) {
  const counts = { single: 0, group: 0, uncertain: 0 };
  for (const row of rows) counts[classifyStampDraft(row.attributes)] += 1;
  return counts;
}

export function stampDraftLabel(attributes?: Record<string, unknown>) {
  const kind = classifyStampDraft(attributes);
  return kind === 'single' ? 'Single-crop draft · identity not certified' : kind === 'group' ? 'Group crop · pending separation into individual records' : 'Uncertain crop · individual separation needs review';
}
