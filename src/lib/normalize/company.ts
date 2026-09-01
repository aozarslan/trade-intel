import {
  collapse,
  foldToAscii,
  levenshteinRatio,
  tokenContainment,
  tokenize,
  tokenSetSimilarity,
} from "./text";

/**
 * Legal-form and boilerplate tokens that carry no identity. Stripping them is
 * what makes "KOLAS MOTOR ANONIM SIRKETI" and "Kolaş Motor A.Ş." comparable.
 *
 * Multi-word phrases are removed first (longest first) so "sanayi ve ticaret"
 * disappears before the single-token pass sees "ve".
 */
const LEGAL_PHRASES: string[] = [
  // Turkish
  "anonim sirketi",
  "limited sirketi",
  "kollektif sirketi",
  "komandit sirketi",
  "sanayi ve ticaret",
  "ticaret ve sanayi",
  "insaat ve ticaret",
  "ithalat ve ihracat",
  "ithalat ihracat",
  "dis ticaret",
  "ic ve dis ticaret",
  "otomotiv yedek parca",
  // English / international
  "import and export",
  "import export",
  "imp exp",
  "co ltd",
  "company limited",
  "private limited",
  "limited liability company",
  "joint stock company",
  "trading co",
  "industry and trade",
];

const LEGAL_TOKENS = new Set<string>([
  // Turkish legal forms and abbreviations
  "as",
  "a s",
  "ltd",
  "sti",
  "ltdsti",
  "sirketi",
  "sirket",
  "anonim",
  "limited",
  "kollektif",
  "komandit",
  "sanayi",
  "san",
  "ticaret",
  "tic",
  "ithalat",
  "ihracat",
  "ith",
  "ihr",
  "pazarlama",
  "paz",
  "holding",
  "grup",
  "group",
  "ve",
  // International legal forms
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "llc",
  "lp",
  "llp",
  "plc",
  "gmbh",
  "ag",
  "sa",
  "sas",
  "sarl",
  "srl",
  "spa",
  "bv",
  "nv",
  "ab",
  "oy",
  "as2",
  "pte",
  "pty",
  "pvt",
  "kft",
  "zrt",
  "doo",
  "sp",
  "zoo",
  "ou",
  "aps",
  // Generic trade boilerplate
  "trading",
  "trade",
  "export",
  "exports",
  "import",
  "imports",
  "international",
  "intl",
  "industry",
  "industrial",
  "industries",
  "manufacturing",
  "manufacture",
  "mfg",
  "enterprise",
  "enterprises",
  "technology",
  "technologies",
  "tech",
]);

export interface NormalizedCompanyName {
  /** Input, untouched. */
  raw: string;
  /** Folded + punctuation-collapsed, legal tokens still present. */
  folded: string;
  /** Identity core: folded with legal/boilerplate tokens removed. */
  normalized: string;
  /** Tokens of `normalized`. */
  tokens: string[];
  /** Legal-form tokens that were removed, in order of appearance. */
  legalTokens: string[];
}

/**
 * Reduce a company's legal name to a comparable identity core.
 *
 * "Kolaş Motor Anonim Şirketi" -> "kolas motor"
 * "KOLAS MOTOR A.S."           -> "kolas motor"
 *
 * If stripping removes everything (e.g. a company literally named "Holding
 * Group"), the folded form is kept so the entity never normalizes to "".
 */
export function normalizeCompanyName(raw: string): NormalizedCompanyName {
  const folded = collapse(foldToAscii(raw ?? ""));

  const legalTokens: string[] = [];

  let working = ` ${folded} `;
  for (const phrase of [...LEGAL_PHRASES].sort((a, b) => b.length - a.length)) {
    const parts = working.split(` ${phrase} `);
    if (parts.length > 1) {
      // Record what was removed so a stripped name stays auditable.
      legalTokens.push(...phrase.split(" "));
      working = parts.join(" ");
    }
  }

  const tokens: string[] = [];
  for (const token of tokenize(working)) {
    // A single letter left over from "A.Ş." style punctuation is noise.
    if (LEGAL_TOKENS.has(token) || (token.length === 1 && !/\d/.test(token))) {
      legalTokens.push(token);
      continue;
    }
    tokens.push(token);
  }

  const normalized = tokens.length > 0 ? tokens.join(" ") : folded;
  return {
    raw,
    folded,
    normalized,
    tokens: tokens.length > 0 ? tokens : tokenize(folded),
    legalTokens,
  };
}

/** Convenience wrapper when only the core string is needed. */
export function companyIdentityKey(raw: string): string {
  return normalizeCompanyName(raw).normalized;
}

export type MatchLevel = "exact" | "high" | "probable" | "uncertain" | "no_match";

export interface CompanyMatch {
  score: number;
  level: MatchLevel;
  /** True only for `exact` and `high`. Anything lower needs human review. */
  autoMergeable: boolean;
  left: NormalizedCompanyName;
  right: NormalizedCompanyName;
}

/**
 * Confidence thresholds. Deliberately conservative: merging two distinct
 * importers corrupts the relationship graph, which is the product's core
 * asset, so anything under 0.98 is queued for review rather than merged.
 */
export const MATCH_THRESHOLDS = {
  high: 0.98,
  probable: 0.85,
  uncertain: 0.65,
} as const;

/**
 * Similarity of two company names.
 *
 *   tokenScore = 0.5 * jaccard(cores) + 0.5 * containment(cores)
 *   score      = 0.7 * tokenScore + 0.3 * levenshteinRatio(cores)
 *
 * Rationale, in the order the terms matter for this data:
 *
 * - Two names built from the SAME identity tokens are the same company
 *   regardless of word order, so an equal token multiset short-circuits to 1.0.
 *   Trade feeds reorder words constantly ("Motor Kolas" / "Kolas Motor").
 * - Jaccard alone punishes containment — a short trade-name record inside a
 *   longer legal name — as hard as it punishes two unrelated companies. The
 *   overlap coefficient offsets that, which is why they are blended evenly.
 * - Edit distance is the smallest term: it only exists to keep transliteration
 *   and OCR variants close after folding, and it misleads on long names.
 */
export function compareCompanyNames(a: string, b: string): CompanyMatch {
  const left = normalizeCompanyName(a);
  const right = normalizeCompanyName(b);

  let score: number;
  if (sameTokenSet(left.tokens, right.tokens)) {
    score = 1;
  } else {
    const tokenScore =
      0.5 * tokenSetSimilarity(left.tokens, right.tokens) +
      0.5 * tokenContainment(left.tokens, right.tokens);
    const editScore = levenshteinRatio(left.normalized, right.normalized);
    score = 0.7 * tokenScore + 0.3 * editScore;
  }

  const rounded = Math.round(score * 10000) / 10000;
  const level = matchLevel(rounded);
  return {
    score: rounded,
    level,
    autoMergeable: level === "exact" || level === "high",
    left,
    right,
  };
}

/** Same identity tokens in any order — order carries no meaning in a name. */
function sameTokenSet(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((token, index) => token === right[index]);
}

function matchLevel(score: number): MatchLevel {
  if (score === 1) return "exact";
  if (score >= MATCH_THRESHOLDS.high) return "high";
  if (score >= MATCH_THRESHOLDS.probable) return "probable";
  if (score >= MATCH_THRESHOLDS.uncertain) return "uncertain";
  return "no_match";
}

export interface ResolutionCandidate<T> {
  entity: T;
  match: CompanyMatch;
}

/**
 * Rank known entities against an incoming name. Returns candidates at or above
 * `uncertain`, best first. Callers decide what to merge: `autoMergeable`
 * candidates can be linked as aliases, everything else is a review queue item.
 */
export function resolveCompany<T>(
  incomingName: string,
  known: readonly T[],
  getName: (entity: T) => string,
  getAliases: (entity: T) => readonly string[] = () => [],
): ResolutionCandidate<T>[] {
  const candidates: ResolutionCandidate<T>[] = [];

  for (const entity of known) {
    const names = [getName(entity), ...getAliases(entity)];
    let best: CompanyMatch | null = null;
    for (const name of names) {
      const match = compareCompanyNames(incomingName, name);
      if (!best || match.score > best.score) best = match;
    }
    if (best && best.level !== "no_match") {
      candidates.push({ entity, match: best });
    }
  }

  return candidates.sort((a, b) => b.match.score - a.match.score);
}
