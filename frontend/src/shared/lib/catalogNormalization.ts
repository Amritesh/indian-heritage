import catalogNormalization from '../../../../shared-data/catalogNormalization.json';
import entityAliases from '../../../../shared-data/entityAliases.json';
import {
  buildCanonicalKeywords,
  buildPublicTags,
  canonicalizeAuthority,
  canonicalizeEntityLabel,
  canonicalizeLocalAuthority,
  canonicalizeMint,
  canonicalizeRuler,
  canonicalizeRulerOrIssuer as canonicalizePublicRulerOrIssuer,
  normalizeAuthorityKey,
  normalizeEntityKey,
  slugifyTag,
  titleCaseWords,
} from './catalogCanonicalization';

export {
  buildCanonicalKeywords,
  buildPublicTags,
  canonicalizeAuthority,
  canonicalizeEntityLabel,
  canonicalizeLocalAuthority,
  canonicalizeMint,
  canonicalizeRuler,
  normalizeAuthorityKey,
  normalizeEntityKey,
  slugifyTag,
  titleCaseWords,
};

// Admin documents retain their established labels and tag order. Public display
// canonicalization has a separate contract; do not change its aliases or source data.
const adminRulerAliases = new Map(
  Object.entries(entityAliases.rulers).map(([alias, label]) => [normalizeEntityKey(alias), label]),
);
for (const [alias, label] of [
  ['mir mahbub ali khan', 'Mir Mahboob Ali Khan'],
  ['mir mahboob ali khan', 'Mir Mahboob Ali Khan'],
  ['ghiyath al din tughlaq', 'Ghiyath al-Din Tughlaq'],
  ['ghiyath al din tughlaq i', 'Ghiyath al-Din Tughlaq'],
]) {
  adminRulerAliases.set(normalizeEntityKey(alias), label);
}

export function canonicalizeRulerOrIssuer(value?: string | null) {
  // Delegate fragment selection and polity rejection before resolving admin aliases.
  const publicLabel = canonicalizePublicRulerOrIssuer(value);
  return adminRulerAliases.get(normalizeEntityKey(publicLabel)) ?? publicLabel;
}

export function buildCanonicalTags(input: Parameters<typeof buildPublicTags>[0]) {
  const ruler = input.ruler ?? input.rulerOrIssuer;
  return Array.from(new Set([
    canonicalizeAuthority(input.authority ?? input.culture),
    canonicalizeLocalAuthority(ruler),
    canonicalizeRulerOrIssuer(ruler),
    String(input.denomination ?? '').replace(/\s+/g, ' ').trim(),
    canonicalizeMint(input.mint ?? input.mintOrPlace),
    ...(input.materials ?? []).map((value) => canonicalizeEntityLabel(value)),
  ].filter(Boolean)));
}

function normalizeDenominationText(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const SHARED_DENOMINATIONS = catalogNormalization.denominations as Array<{
  key: string;
  label: string;
  rank: number;
  baseValue?: number;
  aliases?: string[];
}>;

export function resolveDenomination(value?: string | null) {
  if (!value) {
    return null;
  }

  const normalizedValue = normalizeDenominationText(value);
  const candidateEntries = SHARED_DENOMINATIONS.flatMap((entry) => {
    const candidates = [entry.key, entry.label, ...(entry.aliases ?? [])];

    return candidates.map((candidate) => ({
      entry,
      normalizedCandidate: normalizeDenominationText(candidate),
    }));
  });

  for (const candidate of candidateEntries) {
    if (candidate.normalizedCandidate === normalizedValue) {
      return candidate.entry;
    }
  }

  const matchingEntries = candidateEntries.filter((candidate) =>
    new RegExp(`(^| )${escapeRegExp(candidate.normalizedCandidate)}( |$)`).test(normalizedValue),
  );

  matchingEntries.sort((a, b) => b.normalizedCandidate.length - a.normalizedCandidate.length);

  return matchingEntries[0]?.entry ?? null;
}
