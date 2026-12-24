import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { classifyStampDraft, summarizeStampDrafts } from './stampDrafts';

describe('published source-location records are not stamp quantities', () => {
  it('audits the retained full public snapshot without treating groups as singles', () => {
    const rows = JSON.parse(readFileSync('../.heritage/stamp-corrections-v1/live-items-before.json', 'utf8'));
    expect(rows).toHaveLength(2737);
    expect(summarizeStampDrafts(rows)).toEqual({ single: 2619, group: 114, uncertain: 4 });
  });
  it('does not infer single stamps from visible_units alone', () => {
    expect(classifyStampDraft({ candidate_metadata: { type: 'uncertain', visible_units: 1 } })).toBe('uncertain');
    expect(classifyStampDraft({ candidate_metadata: { type: 'pair', visible_units: 1 } })).toBe('group');
  });
});
