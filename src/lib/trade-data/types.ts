/**
 * Domain types for trade intelligence.
 *
 * DESIGN RULES
 * 1. Any field a provider may not expose is `null`, never `0` and never a
 *    fabricated placeholder. `0` means "measured zero"; `null` means "unknown".
 * 2. Raw provider values (descriptions, names) are preserved verbatim next to
 *    any normalized/derived value. Normalization never overwrites source data.
 * 3. Every record carries `provenance` so any number on screen can be traced
 *    back to a provider and a sync timestamp.
 */

export type TradeDirection = "import" | "export";

export interface Country {
  /** ISO 3166-1 alpha-2, lowercased. Used as the stable id. */
  id: string;
  iso2: string;
  iso3: string;
  name: string;
}

/** Where a record came from. Attached to every provider-sourced object. */
export interface DataProvenance {
  /** Provider id, e.g. "mock" | "volza" | "tradeatlas". */
  source: string;
  /** The provider's own identifier for this record, when it exposes one. */
  sourceId: string | null;
  /** ISO timestamp of the last successful sync for this record. */
  lastSyncedAt: string | null;
}

/**
 * A legal entity in trade data. The same entity can act as a buyer in one
 * shipment and a supplier in another, so buyers and suppliers share this shape.
 */
export interface TradeEntity {
  id: string;
  legalName: string;
  /** Output of `normalizeCompanyName(legalName)`. Never shown as a label. */
  normalizedName: string;
  country: Country;
  city: string | null;
  address: string | null;
  /** Only populated when the provider legally exposes it. */
  taxIdentifier: string | null;
  website: string | null;
  industry: string | null;
  /** Alternative legal names resolved to this entity. */
  aliases: string[];
  provenance: DataProvenance;
}

export type Company = TradeEntity;
export type Supplier = TradeEntity;

/** Lightweight reference embedded in shipments and relationship rows. */
export interface TradeEntityRef {
  id: string;
  legalName: string;
  countryId: string;
}

export type ProductClassificationMethod = "provider" | "rule" | "ai";

export interface ProductClassification {
  method: ProductClassificationMethod;
  /** 0..1. Below 0.65 the UI must not present the label as settled. */
  confidence: number;
  classifiedAt: string;
}

export interface Product {
  id: string;
  /** Verbatim description as it appeared in the source record. */
  rawDescription: string;
  /** Lowercased, de-noised form used for grouping. */
  normalizedDescription: string;
  /** Human-facing grouped concept, e.g. "Brake Chamber". */
  normalizedLabel: string | null;
  category: string | null;
  subcategory: string | null;
  hsCode: string | null;
  classification: ProductClassification | null;
}

export interface Shipment {
  id: string;
  /** Null when the provider does not date the record. */
  shipmentDate: string | null;
  buyer: TradeEntityRef;
  supplier: TradeEntityRef;
  originCountry: Country | null;
  destinationCountry: Country | null;
  quantity: number | null;
  quantityUnit: string | null;
  declaredValue: number | null;
  currency: string | null;
  /** Verbatim source description. Always present, always preserved. */
  productDescription: string;
  /** Derived grouping label. Null when classification is not confident. */
  normalizedProduct: string | null;
  hsCode: string | null;
  portOfOrigin: string | null;
  portOfDestination: string | null;
  provenance: DataProvenance;
}

export interface TrendPoint {
  /** "YYYY-MM" */
  period: string;
  shipmentCount: number;
  declaredValue: number | null;
  currency: string | null;
}

export interface CountryShare {
  country: Country;
  shipmentCount: number;
  /** 0..100, rounded to 2 decimals. */
  sharePct: number;
}

export interface ProductAggregate {
  /** Normalized label when available, otherwise the raw description. */
  label: string;
  normalizedLabel: string | null;
  hsCode: string | null;
  category: string | null;
  shipmentCount: number;
  /** Null when no shipment in the group reported a quantity. */
  totalQuantity: number | null;
  quantityUnit: string | null;
  sharePct: number;
  lastShipmentDate: string | null;
  /** Distinct raw descriptions folded into this group. */
  rawDescriptions: string[];
}

/** One edge of the company <-> supplier graph, with its evidence. */
export interface SupplierRelationship {
  supplier: TradeEntity;
  shipmentCount: number;
  sharePct: number;
  firstShipmentDate: string | null;
  lastShipmentDate: string | null;
  totalQuantity: number | null;
  quantityUnit: string | null;
  totalDeclaredValue: number | null;
  currency: string | null;
  products: ProductAggregate[];
}

export interface BuyerRelationship {
  buyer: TradeEntity;
  shipmentCount: number;
  sharePct: number;
  firstShipmentDate: string | null;
  lastShipmentDate: string | null;
  totalQuantity: number | null;
  quantityUnit: string | null;
  products: ProductAggregate[];
}

/**
 * Data-source transparency, surfaced on every page that renders trade data.
 * `limitations` is provider-specific prose describing what is NOT covered.
 */
export interface CoverageInfo {
  source: string;
  sourceLabel: string;
  lastSyncedAt: string | null;
  dateRange: { from: string; to: string } | null;
  limitations: string[];
  /** True for synthetic/demo datasets. Drives the global demo banner. */
  isDemoData: boolean;
}

export interface TradeSummary {
  entityId: string;
  direction: TradeDirection;
  shipmentCount: number | null;
  /** Distinct counterparties (suppliers for imports, buyers for exports). */
  counterpartyCount: number | null;
  countryCount: number | null;
  topCountry: CountryShare | null;
  countryShares: CountryShare[];
  topProducts: ProductAggregate[];
  firstShipmentDate: string | null;
  lastShipmentDate: string | null;
  totalDeclaredValue: number | null;
  currency: string | null;
  monthlyTrend: TrendPoint[];
  coverage: CoverageInfo;
}

export interface CompanySearchResult {
  company: TradeEntity;
  importShipmentCount: number | null;
  exportShipmentCount: number | null;
  supplierCount: number | null;
  topSourceCountry: Country | null;
  lastShipmentDate: string | null;
  /** 0..1 confidence that this row matches the query string. */
  matchScore: number;
}

export interface SupplierSearchResult {
  supplier: TradeEntity;
  buyerCount: number | null;
  shipmentCount: number | null;
  topProducts: string[];
  buyerCountries: Country[];
  lastShipmentDate: string | null;
  matchScore: number;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  /** Null when the provider cannot report an exact total. */
  total: number | null;
  hasMore: boolean;
}

/* ------------------------------------------------------------------ */
/* Query parameter shapes                                              */
/* ------------------------------------------------------------------ */

export interface DateRange {
  /** ISO date, inclusive. */
  from?: string;
  /** ISO date, inclusive. */
  to?: string;
}

export interface TradeFilters {
  dateRange?: DateRange;
  /** Country ids (ISO alpha-2, lowercase). */
  countryIds?: string[];
  hsCodes?: string[];
  productQuery?: string;
  supplierIds?: string[];
  buyerIds?: string[];
  minShipments?: number;
}

export interface PageParams {
  page?: number;
  pageSize?: number;
}

export type SortDirection = "asc" | "desc";

export interface CompanySearchParams extends PageParams {
  query?: string;
  countryIds?: string[];
  industries?: string[];
  direction?: TradeDirection;
  /** Restrict to companies trading with these counterparty countries. */
  counterpartyCountryIds?: string[];
  hsCodes?: string[];
  productQuery?: string;
  dateRange?: DateRange;
  sortBy?: "relevance" | "shipments" | "suppliers" | "lastShipment" | "name";
  sortDirection?: SortDirection;
}

export interface SupplierSearchParams extends PageParams {
  query?: string;
  countryIds?: string[];
  buyerCountryIds?: string[];
  hsCodes?: string[];
  productQuery?: string;
  dateRange?: DateRange;
  sortBy?: "relevance" | "shipments" | "buyers" | "lastShipment" | "name";
  sortDirection?: SortDirection;
}

export interface ShipmentSearchParams extends PageParams, TradeFilters {
  direction?: TradeDirection;
  buyerId?: string;
  supplierId?: string;
  originCountryIds?: string[];
  destinationCountryIds?: string[];
  sortBy?: "date" | "quantity" | "value";
  sortDirection?: SortDirection;
}

export interface ProductSearchParams extends PageParams {
  query?: string;
  hsCodes?: string[];
  categories?: string[];
  buyerCountryIds?: string[];
  supplierCountryIds?: string[];
  dateRange?: DateRange;
}

/**
 * Operation-level capabilities: which questions a provider can answer at all.
 *
 * This is the contract that lets the UI distinguish two very different facts:
 *   - "this provider cannot answer that"  → explain it
 *   - "there is nothing to show"          → empty state
 * Neither is ever rendered as a zero or an empty table without explanation.
 *
 * A flag may only be true once the operation is implemented AND verified
 * against the provider's documented contract. Declaring a capability the
 * adapter cannot honour is the same failure mode as inventing data.
 */
export interface TradeDataCapabilities {
  companySearch: boolean;
  companyLookup: boolean;
  importSummary: boolean;
  exportSummary: boolean;
  supplierInsights: boolean;
  buyerInsights: boolean;
  shipments: boolean;
  productSearch: boolean;
  hsCodeSearch: boolean;
  companyContacts: boolean;
  countryFilters: boolean;
}

export type TradeDataCapability = keyof TradeDataCapabilities;

/**
 * Field-level availability, separate from operations on purpose.
 *
 * A provider can support `shipments` while never disclosing declared values.
 * Without this split the UI cannot tell "this shipment had no value recorded"
 * from "this provider never discloses values", and both would collapse into
 * an unexplained N/A.
 */
export interface FieldAvailability {
  quantities: boolean;
  declaredValues: boolean;
  ports: boolean;
  hsCodes: boolean;
  taxIdentifiers: boolean;
  contactDetails: boolean;
  shipmentLevelRecords: boolean;
}

export interface ProviderCapabilities {
  operations: TradeDataCapabilities;
  fields: FieldAvailability;
}

/**
 * A credential the provider needs, described without ever carrying its value.
 * `present` is derived from environment inspection; the value is never read
 * into this object, never logged and never sent to the browser.
 */
export interface CredentialRequirement {
  envVar: string;
  required: boolean;
  present: boolean;
  description: string;
}

export type ProviderReachability = "unknown" | "ok" | "failing" | "not_configured";

/**
 * Operational health of a provider, safe to render in a diagnostics UI.
 *
 * Deliberately contains no secrets: credentials appear as names plus a
 * present/absent flag, and error messages come from the typed error mapping
 * rather than raw provider output.
 */
export interface ProviderStatus {
  id: string;
  label: string;
  isDemo: boolean;
  /** True when every required credential is present and the adapter builds. */
  configured: boolean;
  credentials: CredentialRequirement[];
  capabilities: ProviderCapabilities;
  /** Null when the provider could not be constructed or coverage failed. */
  coverage: CoverageInfo | null;
  reachability: ProviderReachability;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  /** Typed code plus safe copy. Never raw provider output. */
  lastError: { code: string; message: string } | null;
  /** Requests observed in this process since boot. */
  requestCount: number;
  cacheHitCount: number;
  /** Notes explaining why a capability is off, e.g. "mapping not implemented". */
  notes: string[];
}
