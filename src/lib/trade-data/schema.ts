import { z } from "zod";

/**
 * Runtime schemas for the normalized domain model.
 *
 * These are the machine-readable form of the rules in docs/API.md. Two uses:
 *
 *  1. The provider contract suite validates every provider's output against
 *     them, so Volza and TradeAtlas are held to exactly the same shape the
 *     mock provider satisfies today.
 *  2. A real adapter can validate its own mapping output before returning it,
 *     turning a silent field-name mistake into a `bad_response` error instead
 *     of a wrong number on a page.
 *
 * Note the deliberate use of `.nullable()` rather than `.optional()`: a field
 * must be PRESENT and explicitly null when unknown. An absent key would let a
 * mapping bug pass as "the provider had nothing to say".
 */

export const countrySchema = z.object({
  id: z.string().min(1),
  iso2: z.string().length(2),
  iso3: z.string().length(3),
  name: z.string().min(1),
});

/** Provenance is mandatory on every provider-sourced object. */
export const provenanceSchema = z.object({
  source: z.string().min(1),
  sourceId: z.string().min(1).nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
});

export const tradeEntitySchema = z.object({
  id: z.string().min(1),
  legalName: z.string().min(1),
  normalizedName: z.string().min(1),
  country: countrySchema,
  city: z.string().nullable(),
  address: z.string().nullable(),
  taxIdentifier: z.string().nullable(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  aliases: z.array(z.string()),
  provenance: provenanceSchema,
});

export const tradeEntityRefSchema = z.object({
  id: z.string().min(1),
  legalName: z.string().min(1),
  countryId: z.string().min(1),
});

/** ISO calendar date, the form every provider date is normalized into. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const shipmentSchema = z.object({
  id: z.string().min(1),
  shipmentDate: isoDate.nullable(),
  buyer: tradeEntityRefSchema,
  supplier: tradeEntityRefSchema,
  originCountry: countrySchema.nullable(),
  destinationCountry: countrySchema.nullable(),
  // Non-negative, but 0 is legal: it means a measured zero, unlike null.
  quantity: z.number().nonnegative().nullable(),
  quantityUnit: z.string().min(1).nullable(),
  declaredValue: z.number().nonnegative().nullable(),
  currency: z.string().min(1).nullable(),
  productDescription: z.string().min(1),
  normalizedProduct: z.string().min(1).nullable(),
  hsCode: z.string().min(1).nullable(),
  portOfOrigin: z.string().min(1).nullable(),
  portOfDestination: z.string().min(1).nullable(),
  provenance: provenanceSchema,
});

export const productAggregateSchema = z.object({
  label: z.string().min(1),
  normalizedLabel: z.string().min(1).nullable(),
  hsCode: z.string().min(1).nullable(),
  category: z.string().min(1).nullable(),
  shipmentCount: z.number().int().nonnegative(),
  totalQuantity: z.number().nonnegative().nullable(),
  quantityUnit: z.string().min(1).nullable(),
  sharePct: z.number().min(0).max(100),
  lastShipmentDate: isoDate.nullable(),
  rawDescriptions: z.array(z.string().min(1)).min(1),
});

export const countryShareSchema = z.object({
  country: countrySchema,
  shipmentCount: z.number().int().nonnegative(),
  sharePct: z.number().min(0).max(100),
});

export const trendPointSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
  shipmentCount: z.number().int().nonnegative(),
  declaredValue: z.number().nullable(),
  currency: z.string().nullable(),
});

export const coverageSchema = z.object({
  source: z.string().min(1),
  sourceLabel: z.string().min(1),
  lastSyncedAt: z.string().nullable(),
  dateRange: z.object({ from: z.string(), to: z.string() }).nullable(),
  limitations: z.array(z.string()),
  isDemoData: z.boolean(),
});

export const tradeSummarySchema = z.object({
  entityId: z.string().min(1),
  direction: z.enum(["import", "export"]),
  shipmentCount: z.number().int().nonnegative().nullable(),
  counterpartyCount: z.number().int().nonnegative().nullable(),
  countryCount: z.number().int().nonnegative().nullable(),
  topCountry: countryShareSchema.nullable(),
  countryShares: z.array(countryShareSchema),
  topProducts: z.array(productAggregateSchema),
  firstShipmentDate: isoDate.nullable(),
  lastShipmentDate: isoDate.nullable(),
  totalDeclaredValue: z.number().nullable(),
  currency: z.string().nullable(),
  monthlyTrend: z.array(trendPointSchema),
  coverage: coverageSchema,
});

export const supplierRelationshipSchema = z.object({
  supplier: tradeEntitySchema,
  shipmentCount: z.number().int().nonnegative(),
  sharePct: z.number().min(0).max(100),
  firstShipmentDate: isoDate.nullable(),
  lastShipmentDate: isoDate.nullable(),
  totalQuantity: z.number().nonnegative().nullable(),
  quantityUnit: z.string().min(1).nullable(),
  totalDeclaredValue: z.number().nullable(),
  currency: z.string().nullable(),
  products: z.array(productAggregateSchema),
});

export const buyerRelationshipSchema = z.object({
  buyer: tradeEntitySchema,
  shipmentCount: z.number().int().nonnegative(),
  sharePct: z.number().min(0).max(100),
  firstShipmentDate: isoDate.nullable(),
  lastShipmentDate: isoDate.nullable(),
  totalQuantity: z.number().nonnegative().nullable(),
  quantityUnit: z.string().min(1).nullable(),
  products: z.array(productAggregateSchema),
});

export const companySearchResultSchema = z.object({
  company: tradeEntitySchema,
  importShipmentCount: z.number().int().nonnegative().nullable(),
  exportShipmentCount: z.number().int().nonnegative().nullable(),
  supplierCount: z.number().int().nonnegative().nullable(),
  topSourceCountry: countrySchema.nullable(),
  lastShipmentDate: isoDate.nullable(),
  matchScore: z.number().min(0).max(1),
});

export const supplierSearchResultSchema = z.object({
  supplier: tradeEntitySchema,
  buyerCount: z.number().int().nonnegative().nullable(),
  shipmentCount: z.number().int().nonnegative().nullable(),
  topProducts: z.array(z.string()),
  buyerCountries: z.array(countrySchema),
  lastShipmentDate: isoDate.nullable(),
  matchScore: z.number().min(0).max(1),
});

export function pagedSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive().max(200),
    total: z.number().int().nonnegative().nullable(),
    hasMore: z.boolean(),
  });
}

export const capabilitiesSchema = z.object({
  operations: z.object({
    companySearch: z.boolean(),
    companyLookup: z.boolean(),
    importSummary: z.boolean(),
    exportSummary: z.boolean(),
    supplierInsights: z.boolean(),
    buyerInsights: z.boolean(),
    shipments: z.boolean(),
    productSearch: z.boolean(),
    hsCodeSearch: z.boolean(),
    companyContacts: z.boolean(),
    countryFilters: z.boolean(),
  }),
  fields: z.object({
    quantities: z.boolean(),
    declaredValues: z.boolean(),
    ports: z.boolean(),
    hsCodes: z.boolean(),
    taxIdentifiers: z.boolean(),
    contactDetails: z.boolean(),
    shipmentLevelRecords: z.boolean(),
  }),
});
