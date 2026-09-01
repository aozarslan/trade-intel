import { z } from "zod";

/** Next.js 15+ passes searchParams as a promise of possibly-repeated values. */
export type RawSearchParams = Record<string, string | string[] | undefined>;

export function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Comma-separated multi-value filter, e.g. ?country=cn,de */
export function list(value: string | string[] | undefined): string[] | undefined {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (!raw) return undefined;
  const items = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function dateRange(
  from: string | undefined,
  to: string | undefined,
): { from?: string; to?: string } | undefined {
  const parsedFrom = from && isoDate.safeParse(from).success ? from : undefined;
  const parsedTo = to && isoDate.safeParse(to).success ? to : undefined;
  if (!parsedFrom && !parsedTo) return undefined;
  return { from: parsedFrom, to: parsedTo };
}

export function pageNumber(value: string | string[] | undefined): number {
  const parsed = Number(first(value));
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

/** Flatten to single values, for round-tripping into pagination links. */
export function flatten(params: RawSearchParams): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(params)) {
    out[key] = first(value);
  }
  return out;
}
