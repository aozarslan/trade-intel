/**
 * Turkish-aware text folding shared by company and product normalization.
 *
 * `String.prototype.toLowerCase()` is wrong for Turkish input: "I" folds to
 * "i" (correct for the dotted Turkish "İ" but not for a dotless "I") and "ı"
 * survives as a distinct codepoint. Trade data mixes both conventions for the
 * same company, so we fold every Turkish letter to its ASCII counterpart
 * explicitly before lowercasing.
 */
const TURKISH_FOLD: Record<string, string> = {
  ı: "i",
  İ: "i",
  I: "i",
  i: "i",
  ş: "s",
  Ş: "s",
  ğ: "g",
  Ğ: "g",
  ü: "u",
  Ü: "u",
  ö: "o",
  Ö: "o",
  ç: "c",
  Ç: "c",
  â: "a",
  Â: "a",
  î: "i",
  Î: "i",
  û: "u",
  Û: "u",
};

export function foldTurkish(input: string): string {
  let out = "";
  for (const char of input) {
    out += TURKISH_FOLD[char] ?? char;
  }
  return out;
}

/** Fold Turkish letters, strip remaining diacritics, lowercase. */
export function foldToAscii(input: string): string {
  return foldTurkish(input)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Collapse punctuation and whitespace runs into single spaces. */
export function collapse(input: string): string {
  return input
    .replace(/[.,;:/\\()[\]{}"'`_+*|!?<>@#$%^~&-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  return collapse(input).split(" ").filter(Boolean);
}

/** Levenshtein distance, iterative with a single rolling row. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  const current = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    previous = current.slice();
  }
  return previous[b.length];
}

/** 1 = identical, 0 = nothing in common. */
export function levenshteinRatio(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}

/** Jaccard similarity over token sets. Order-insensitive. */
export function tokenSetSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  const left = new Set(a);
  const right = new Set(b);
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) intersection += 1;
  }
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Overlap coefficient: intersection over the SMALLER set.
 *
 * Complements Jaccard for company names, where one record is often a prefix of
 * a longer legal name ("Kolas Motor" inside "Kolas Motor Yedek Parca"). Jaccard
 * alone punishes that containment as hard as it punishes two unrelated names.
 */
export function tokenContainment(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const left = new Set(a);
  const right = new Set(b);
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) intersection += 1;
  }
  return intersection / Math.min(left.size, right.size);
}
