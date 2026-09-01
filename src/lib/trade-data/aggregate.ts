import { classifyProduct } from "@/lib/normalize/product";
import type {
  BuyerRelationship,
  CountryShare,
  Country,
  CoverageInfo,
  ProductAggregate,
  Shipment,
  SupplierRelationship,
  TradeDirection,
  TradeEntity,
  TradeSummary,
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


/* ------------------------------------------------------------------ */
/* Relationship and summary builders                                   */
/*                                                                     */
/* Extracted from the mock provider so any provider returning          */
/* shipment-level records gets identical graph construction. When the  */
/* Volza adapter is mapped it maps payloads to `Shipment[]` and reuses */
/* everything below, rather than reimplementing aggregation that the   */
/* contract tests already pin down.                                    */
/* ------------------------------------------------------------------ */

export function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/**
 * Totals a group's quantities only when the group reports ONE unit.
 * Adding 500 PCS to 12 SET produces a number that means nothing, so a mixed
 * group reports null — the UI then renders N/A rather than a false total.
 */
export function quantityRollup(shipments: Shipment[]): {
  totalQuantity: number | null;
  quantityUnit: string | null;
} {
  const units = new Set(shipments.map((s) => s.quantityUnit).filter((u): u is string => Boolean(u)));
  if (units.size !== 1) return { totalQuantity: null, quantityUnit: null };
  return {
    totalQuantity: nullableSum(shipments.map((s) => s.quantity)),
    quantityUnit: [...units][0],
  };
}

function sharePct(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 10000) / 100;
}

export type EntityResolver = (id: string) => TradeEntity | null;

/** Company → suppliers edges, with the evidence that produced each edge. */
export function buildSupplierRelationships(
  shipments: Shipment[],
  resolve: EntityResolver,
): SupplierRelationship[] {
  const total = shipments.length;
  const rows: SupplierRelationship[] = [];

  for (const [supplierId, group] of groupBy(shipments, (s) => s.supplier.id)) {
    const supplier = resolve(supplierId);
    if (!supplier) continue;
    rows.push({
      supplier,
      shipmentCount: group.length,
      sharePct: sharePct(group.length, total),
      firstShipmentDate: shipmentDates.min(group.map((s) => s.shipmentDate)),
      lastShipmentDate: shipmentDates.max(group.map((s) => s.shipmentDate)),
      ...quantityRollup(group),
      totalDeclaredValue: nullableSum(group.map((s) => s.declaredValue)),
      currency: group.find((s) => s.currency)?.currency ?? null,
      products: productAggregates(group),
    });
  }

  return rows.sort((a, b) => b.shipmentCount - a.shipmentCount);
}

/** Supplier → buyers edges. The "who else buys from this supplier" query. */
export function buildBuyerRelationships(
  shipments: Shipment[],
  resolve: EntityResolver,
): BuyerRelationship[] {
  const total = shipments.length;
  const rows: BuyerRelationship[] = [];

  for (const [buyerId, group] of groupBy(shipments, (s) => s.buyer.id)) {
    const buyer = resolve(buyerId);
    if (!buyer) continue;
    rows.push({
      buyer,
      shipmentCount: group.length,
      sharePct: sharePct(group.length, total),
      firstShipmentDate: shipmentDates.min(group.map((s) => s.shipmentDate)),
      lastShipmentDate: shipmentDates.max(group.map((s) => s.shipmentDate)),
      ...quantityRollup(group),
      products: productAggregates(group),
    });
  }

  return rows.sort((a, b) => b.shipmentCount - a.shipmentCount);
}

/** Headline figures for an entity, all derived from the records themselves. */
export function summarizeShipments(
  entityId: string,
  direction: TradeDirection,
  shipments: Shipment[],
  coverage: CoverageInfo,
): TradeSummary {
  const side = direction === "import" ? "origin" : "destination";
  const shares = countryShares(shipments, side);

  return {
    entityId,
    direction,
    shipmentCount: shipments.length,
    counterpartyCount: distinctCount(shipments, (shipment) =>
      direction === "import" ? shipment.supplier.id : shipment.buyer.id,
    ),
    countryCount: shares.length,
    topCountry: shares[0] ?? null,
    countryShares: shares,
    topProducts: productAggregates(shipments).slice(0, 10),
    firstShipmentDate: shipmentDates.min(shipments.map((s) => s.shipmentDate)),
    lastShipmentDate: shipmentDates.max(shipments.map((s) => s.shipmentDate)),
    totalDeclaredValue: nullableSum(shipments.map((s) => s.declaredValue)),
    currency: shipments.find((s) => s.currency)?.currency ?? null,
    monthlyTrend: monthlyTrend(shipments),
    coverage,
  };
}

/**
 * Drop records whose (source, source_shipment_id) pair has already been seen.
 *
 * The database enforces this with a unique constraint; adapters need the same
 * guarantee in memory, because a provider that paginates over a moving result
 * set can return the same record twice and silently double every count built
 * from it.
 */
export function dedupeShipments(shipments: Shipment[]): Shipment[] {
  const seen = new Set<string>();
  const out: Shipment[] = [];
  for (const shipment of shipments) {
    const key = `${shipment.provenance.source}::${shipment.provenance.sourceId ?? shipment.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(shipment);
  }
  return out;
}
