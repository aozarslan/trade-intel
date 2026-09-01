import type { ProductClassification } from "@/lib/trade-data/types";
import { collapse, foldToAscii, tokenize } from "./text";

/**
 * Product normalization is rule-driven and industry-agnostic: the rule table
 * below is data, not logic. Adding tomato paste or PET preform coverage means
 * appending rules, never touching a branch.
 *
 * The raw description is NEVER replaced. `classifyProduct` returns a label
 * alongside the input; callers persist both (see Shipment.productDescription
 * vs Shipment.normalizedProduct).
 */

/** Filler that appears in customs descriptions without narrowing meaning. */
const NOISE_TOKENS = new Set([
  "the",
  "and",
  "for",
  "with",
  "used",
  "use",
  "in",
  "of",
  "to",
  "a",
  "an",
  "type",
  "model",
  "new",
  "unused",
  "pcs",
  "pc",
  "piece",
  "pieces",
  "set",
  "sets",
  "item",
  "items",
  "goods",
  "product",
  "products",
  "various",
  "assorted",
  "other",
  "part",
  "parts",
  "spare",
  "quality",
  "grade",
  "brand",
  "oem",
]);

export interface NormalizedProductDescription {
  raw: string;
  /** Folded, punctuation-collapsed, noise tokens removed. */
  normalized: string;
  tokens: string[];
}

export function normalizeProductDescription(raw: string): NormalizedProductDescription {
  const folded = collapse(foldToAscii(raw ?? ""));
  const tokens = tokenize(folded).filter((token) => !NOISE_TOKENS.has(token) && token.length > 1);
  return {
    raw,
    normalized: tokens.length > 0 ? tokens.join(" ") : folded,
    tokens: tokens.length > 0 ? tokens : tokenize(folded),
  };
}

export interface ProductRule {
  id: string;
  /** Human-facing grouped concept, e.g. "Brake Chamber". */
  label: string;
  category: string;
  subcategory: string | null;
  /** Indicative HS heading. Never overrides an HS code from the source record. */
  hsCode: string | null;
  /**
   * Each entry is an AND-group of normalized terms. The rule matches when any
   * one group is fully present in the normalized description.
   */
  matches: string[][];
}

/**
 * Seed rules. Two industries are covered on purpose, to keep the pipeline
 * honest about being industry-agnostic.
 */
export const PRODUCT_RULES: ProductRule[] = [
  // --- Automotive spare parts -------------------------------------------
  {
    id: "brake-chamber",
    label: "Brake Chamber",
    category: "Automotive Spare Parts",
    subcategory: "Braking System",
    hsCode: "8708.30",
    matches: [["brake", "chamber"], ["brake", "room"]],
  },
  {
    id: "brake-pad",
    label: "Brake Pad",
    category: "Automotive Spare Parts",
    subcategory: "Braking System",
    hsCode: "8708.30",
    matches: [["brake", "pad"], ["brake", "lining"], ["disc", "pad"]],
  },
  {
    id: "brake-disc",
    label: "Brake Disc",
    category: "Automotive Spare Parts",
    subcategory: "Braking System",
    hsCode: "8708.30",
    matches: [["brake", "disc"], ["brake", "rotor"], ["brake", "drum"]],
  },
  {
    id: "clutch-kit",
    label: "Clutch Kit",
    category: "Automotive Spare Parts",
    subcategory: "Transmission",
    hsCode: "8708.93",
    matches: [["clutch", "kit"], ["clutch", "disc"], ["clutch", "cover"]],
  },
  {
    id: "shock-absorber",
    label: "Shock Absorber",
    category: "Automotive Spare Parts",
    subcategory: "Suspension",
    hsCode: "8708.80",
    matches: [["shock", "absorber"], ["damper", "suspension"]],
  },
  {
    id: "wheel-hub-bearing",
    label: "Wheel Hub Bearing",
    category: "Automotive Spare Parts",
    subcategory: "Suspension",
    hsCode: "8482.10",
    matches: [["wheel", "hub", "bearing"], ["hub", "bearing"], ["wheel", "bearing"]],
  },
  {
    id: "air-filter",
    label: "Air Filter",
    category: "Automotive Spare Parts",
    subcategory: "Filtration",
    hsCode: "8421.31",
    matches: [["air", "filter"], ["air", "cleaner", "element"]],
  },
  {
    id: "oil-filter",
    label: "Oil Filter",
    category: "Automotive Spare Parts",
    subcategory: "Filtration",
    hsCode: "8421.23",
    matches: [["oil", "filter"], ["lubricant", "filter"]],
  },
  {
    id: "turbocharger",
    label: "Turbocharger",
    category: "Automotive Spare Parts",
    subcategory: "Engine",
    hsCode: "8414.80",
    matches: [["turbocharger"], ["turbo", "charger"]],
  },
  {
    id: "leaf-spring",
    label: "Leaf Spring",
    category: "Automotive Spare Parts",
    subcategory: "Suspension",
    hsCode: "7320.10",
    matches: [["leaf", "spring"]],
  },
  {
    id: "air-dryer",
    label: "Air Dryer",
    category: "Automotive Spare Parts",
    subcategory: "Braking System",
    hsCode: "8421.39",
    matches: [["air", "dryer"], ["air", "drier"]],
  },
  {
    id: "steering-pump",
    label: "Steering Pump",
    category: "Automotive Spare Parts",
    subcategory: "Steering",
    hsCode: "8413.60",
    matches: [["steering", "pump"], ["power", "steering", "pump"]],
  },

  // --- Food processing / tomato paste ------------------------------------
  {
    id: "tomato-paste",
    label: "Tomato Paste",
    category: "Food Products",
    subcategory: "Processed Vegetables",
    hsCode: "2002.90",
    matches: [["tomato", "paste"], ["tomato", "concentrate"], ["double", "concentrated", "tomato"]],
  },
  {
    id: "aseptic-bag",
    label: "Aseptic Bag",
    category: "Food Packaging",
    subcategory: "Flexible Packaging",
    hsCode: "3923.21",
    matches: [["aseptic", "bag"], ["aseptic", "liner"], ["bag", "in", "drum"]],
  },
  {
    id: "tinplate-can",
    label: "Tinplate Can",
    category: "Food Packaging",
    subcategory: "Metal Packaging",
    hsCode: "7310.21",
    matches: [["tinplate", "can"], ["tin", "can", "food"], ["easy", "open", "end"]],
  },
  {
    id: "citric-acid",
    label: "Citric Acid",
    category: "Food Ingredients",
    subcategory: "Acidulants",
    hsCode: "2918.14",
    matches: [["citric", "acid"]],
  },
  {
    id: "pectin",
    label: "Pectin",
    category: "Food Ingredients",
    subcategory: "Hydrocolloids",
    hsCode: "1302.20",
    matches: [["pectin"]],
  },
  {
    id: "evaporator",
    label: "Evaporator",
    category: "Food Processing Machinery",
    subcategory: "Concentration",
    hsCode: "8419.89",
    matches: [["evaporator"], ["falling", "film", "evaporator"]],
  },
  {
    id: "filling-machine",
    label: "Filling Machine",
    category: "Food Processing Machinery",
    subcategory: "Filling & Sealing",
    hsCode: "8422.30",
    matches: [["filling", "machine"], ["aseptic", "filler"], ["filler", "machine"]],
  },
  {
    id: "pallet-stretch-film",
    label: "Stretch Film",
    category: "Food Packaging",
    subcategory: "Flexible Packaging",
    hsCode: "3920.10",
    matches: [["stretch", "film"], ["pallet", "wrap"]],
  },
];

export interface ClassifiedProduct {
  raw: string;
  normalizedDescription: string;
  /** Null when no rule matched — the UI then falls back to the raw string. */
  label: string | null;
  category: string | null;
  subcategory: string | null;
  /** Indicative only. A source HS code always wins. */
  hsCode: string | null;
  classification: ProductClassification | null;
}

/**
 * Rule-based classification. Confidence is the share of the description's own
 * tokens explained by the matched rule, floored at 0.7 for a full AND-group
 * hit — a long description with one unambiguous match is still a match.
 */
export function classifyProduct(rawDescription: string, sourceHsCode?: string | null): ClassifiedProduct {
  const { normalized, tokens } = normalizeProductDescription(rawDescription);
  const tokenSet = new Set(tokens);

  let best: { rule: ProductRule; matched: number } | null = null;
  for (const rule of PRODUCT_RULES) {
    for (const group of rule.matches) {
      const hit = group.every((term) => tokenSet.has(term));
      if (hit && (!best || group.length > best.matched)) {
        best = { rule, matched: group.length };
      }
    }
  }

  if (!best) {
    return {
      raw: rawDescription,
      normalizedDescription: normalized,
      label: null,
      category: null,
      subcategory: null,
      hsCode: sourceHsCode ?? null,
      classification: null,
    };
  }

  const coverage = tokens.length === 0 ? 0 : best.matched / tokens.length;
  const confidence = Math.min(0.99, Math.max(0.7, 0.7 + coverage * 0.29));

  return {
    raw: rawDescription,
    normalizedDescription: normalized,
    label: best.rule.label,
    category: best.rule.category,
    subcategory: best.rule.subcategory,
    // A code from the source record is authoritative; the rule only fills gaps.
    hsCode: sourceHsCode ?? best.rule.hsCode,
    classification: {
      method: "rule",
      confidence: Math.round(confidence * 100) / 100,
      classifiedAt: new Date().toISOString(),
    },
  };
}

/** Grouping key: the rule label when confident, otherwise the normalized text. */
export function productGroupKey(rawDescription: string): string {
  const classified = classifyProduct(rawDescription);
  return classified.label ?? classified.normalizedDescription;
}
