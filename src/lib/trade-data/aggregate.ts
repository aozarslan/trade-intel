import { classifyProduct } from "@/lib/normalize/product";
import type {
  CountryShare,
  Country,
  ProductAggregate,
  Shipment,
  TrendPoint,
} from "./types";

/**
 * Aggregations over shipment-level records. Shared by any provider that can
 * return raw shipments (the mock provider today, a DB-backed provider later)
 * so every headline number in the UI is derived from records that exist.
 *
 * Rule enforced throughout: a total is `null` when NO contributing record
 * reported the field. Summing `null` into `0` would fabricate a measurement.
 */

function pct(part: number, whole: number): number {
  if (whole === 0) return 0;
  return Math.round((part / whole) * 10000) / 100;
}

/** Sum that stays null unless at least one value was present. */
function nullableSum(values: (number | null)[]): number | null {
  let total = 0;
  let seen = false;
  for (const value of values) {
    if (value === null) continue;
    total += value;
    seen = true;
  }
  return seen ? Math.round(total * 100) / 100 : null;
}

function maxDate(dates: (string | null)[]): string | null {
  let best: string | null = null;
  for (const date of dates) {
    if (!date) continue;
    if (!best || date > best) best = date;
  }
  return best;
}

function minDate(dates: (string | null)[]): string | null {
  let best: string | null = null;
  for (const date of dates) {
    if (!date) continue;
    if (!best || date < best) best = date;
  }
  return best;
}

export const shipmentDates = { min: minDate, max: maxDate };
export { nullableSum };

export function countryShares(
  shipments: Shipment[],
  side: "origin" | "destination",
): CountryShare[] {
  const buckets = new Map<string, { country: Country; count: number }>();
  for (const shipment of shipments) {
    const country = side === "origin" ? shipment.originCountry : shipment.destinationCountry;
    if (!country) continue;
    const bucket = buckets.get(country.id) ?? { country, count: 0 };
    bucket.count += 1;
    buckets.set(country.id, bucket);
  }

  const total = [...buckets.values()].reduce((sum, bucket) => sum + bucket.count, 0);
  return [...buckets.values()]
    .map((bucket) => ({
      country: bucket.country,
      shipmentCount: bucket.count,
      sharePct: pct(bucket.count, total),
    }))
    .sort((a, b) => b.shipmentCount - a.shipmentCount);
}

/**
 * Group shipments into product concepts.
 *
 * Grouping key is the normalized label when classification is confident, and
 * the raw description otherwise — an unclassified product stays visible under
 * its own customs wording instead of being merged into a bucket it may not
 * belong to. `rawDescriptions` always lists what was folded together.
 */
export function productAggregates(shipments: Shipment[]): ProductAggregate[] {
  interface Bucket {
    label: string;
    normalizedLabel: string | null;
    category: string | null;
    hsCodes: Map<string, number>;
    units: Map<string, number>;
    quantities: (number | null)[];
    dates: (string | null)[];
    raw: Set<string>;
    count: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const shipment of shipments) {
    const classified = classifyProduct(shipment.productDescription, shipment.hsCode);
    const label = shipment.normalizedProduct ?? classified.label ?? shipment.productDescription;
    const key = label.toLowerCase();

    const bucket: Bucket = buckets.get(key) ?? {
      label,
      normalizedLabel: shipment.normalizedProduct ?? classified.label,
      category: classified.category,
      hsCodes: new Map(),
      units: new Map(),
      quantities: [],
      dates: [],
      raw: new Set(),
      count: 0,
    };

    bucket.count += 1;
    bucket.quantities.push(shipment.quantity);
    bucket.dates.push(shipment.shipmentDate);
    bucket.raw.add(shipment.productDescription);
    if (shipment.hsCode) bucket.hsCodes.set(shipment.hsCode, (bucket.hsCodes.get(shipment.hsCode) ?? 0) + 1);
    if (shipment.quantityUnit) {
      bucket.units.set(shipment.quantityUnit, (bucket.units.get(shipment.quantityUnit) ?? 0) + 1);
    }
    buckets.set(key, bucket);
  }

  const total = shipments.length;
  return [...buckets.values()]
    .map((bucket) => {
      const units = [...bucket.units.entries()].sort((a, b) => b[1] - a[1]);
      // Quantities across mixed units are not comparable, so only total when
      // the group reports a single unit.
      const singleUnit = units.length === 1 ? units[0][0] : null;
      return {
        label: bucket.label,
        normalizedLabel: bucket.normalizedLabel,
        hsCode: [...bucket.hsCodes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        category: bucket.category,
        shipmentCount: bucket.count,
        totalQuantity: singleUnit ? nullableSum(bucket.quantities) : null,
        quantityUnit: singleUnit,
        sharePct: pct(bucket.count, total),
        lastShipmentDate: maxDate(bucket.dates),
        rawDescriptions: [...bucket.raw].sort(),
      } satisfies ProductAggregate;
    })
    .sort((a, b) => b.shipmentCount - a.shipmentCount);
}

/** Monthly shipment counts, with empty months filled in as measured zeros. */
export function monthlyTrend(shipments: Shipment[]): TrendPoint[] {
  const buckets = new Map<string, { count: number; values: (number | null)[]; currency: string | null }>();

  for (const shipment of shipments) {
    if (!shipment.shipmentDate) continue;
    const period = shipment.shipmentDate.slice(0, 7);
    const bucket = buckets.get(period) ?? { count: 0, values: [], currency: null };
    bucket.count += 1;
    bucket.values.push(shipment.declaredValue);
    if (shipment.currency) bucket.currency = shipment.currency;
    buckets.set(period, bucket);
  }

  const periods = [...buckets.keys()].sort();
  if (periods.length === 0) return [];

  const filled: TrendPoint[] = [];
  const [startYear, startMonth] = periods[0].split("-").map(Number);
  const [endYear, endMonth] = periods[periods.length - 1].split("-").map(Number);
  const cursor = new Date(Date.UTC(startYear, startMonth - 1, 1));
  const end = Date.UTC(endYear, endMonth - 1, 1);

  while (cursor.getTime() <= end) {
    const period = cursor.toISOString().slice(0, 7);
    const bucket = buckets.get(period);
    filled.push({
      period,
      // A month inside the observed window with no record is a real zero.
      shipmentCount: bucket?.count ?? 0,
      declaredValue: bucket ? nullableSum(bucket.values) : null,
      currency: bucket?.currency ?? null,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return filled;
}

export function distinctCount<T>(items: T[], key: (item: T) => string | null): number {
  const set = new Set<string>();
  for (const item of items) {
    const value = key(item);
    if (value) set.add(value);
  }
  return set.size;
}
