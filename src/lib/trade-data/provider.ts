import type {
  BuyerRelationship,
  Company,
  CompanySearchParams,
  CompanySearchResult,
  CoverageInfo,
  Paged,
  PageParams,
  ProductAggregate,
  ProductSearchParams,
  ProviderCapabilities,
  Shipment,
  ShipmentSearchParams,
  Supplier,
  SupplierRelationship,
  SupplierSearchParams,
  SupplierSearchResult,
  TradeDataCapability,
  TradeFilters,
  TradeSummary,
} from "./types";

/**
 * The single boundary between the application and any commercial trade-data
 * source. Nothing outside `src/lib/trade-data/providers/*` may import a
 * provider SDK, hit a provider URL, or read a provider API key.
 *
 * Adding a provider means implementing this interface and registering it in
 * `./index.ts` — no UI or route changes.
 */
export interface TradeDataProvider {
  /** Stable machine id, matches TRADE_DATA_PROVIDER. */
  readonly id: string;
  /** Human label shown in the data-source footer. */
  readonly label: string;
  /** True for synthetic datasets. Drives the "DEMO DATA" banner. */
  readonly isDemo: boolean;

  capabilities(): ProviderCapabilities;
  coverage(): Promise<CoverageInfo>;

  searchCompanies(params: CompanySearchParams): Promise<Paged<CompanySearchResult>>;
  getCompany(companyId: string): Promise<Company | null>;

  getCompanyImportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null>;
  getCompanyExportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null>;

  /** Suppliers that ship TO `companyId`. */
  getSuppliers(
    companyId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<SupplierRelationship>>;
  /** Buyers that receive FROM `companyId`. */
  getBuyers(
    companyId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>>;

  searchSuppliers(params: SupplierSearchParams): Promise<Paged<SupplierSearchResult>>;
  getSupplier(supplierId: string): Promise<Supplier | null>;
  /** Answers "who else buys from this supplier?" — the core graph query. */
  getSupplierBuyers(
    supplierId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>>;

  getShipments(params: ShipmentSearchParams): Promise<Paged<Shipment>>;
  getProducts(params: ProductSearchParams): Promise<Paged<ProductAggregate>>;
}

/**
 * Every capability off. Providers spread this and enable only what they have
 * implemented AND verified. Starting from "nothing works" means a
 * half-finished adapter under-promises instead of over-promising.
 */
export const NO_CAPABILITIES: ProviderCapabilities = {
  operations: {
    companySearch: false,
    companyLookup: false,
    importSummary: false,
    exportSummary: false,
    supplierInsights: false,
    buyerInsights: false,
    shipments: false,
    productSearch: false,
    hsCodeSearch: false,
    companyContacts: false,
    countryFilters: false,
  },
  fields: {
    quantities: false,
    declaredValues: false,
    ports: false,
    hsCodes: false,
    taxIdentifiers: false,
    contactDetails: false,
    shipmentLevelRecords: false,
  },
};

/**
 * Which capability each interface method requires.
 *
 * The contract suite uses this to assert the two-way rule that keeps the
 * capability model honest:
 *   capability true  → the method must not throw `not_supported`
 *   capability false → the method must throw `not_supported`
 * A provider therefore cannot advertise something it does not implement, nor
 * silently implement something it has not declared.
 */
export const OPERATION_CAPABILITY = {
  searchCompanies: "companySearch",
  getCompany: "companyLookup",
  getCompanyImportSummary: "importSummary",
  getCompanyExportSummary: "exportSummary",
  getSuppliers: "supplierInsights",
  getBuyers: "buyerInsights",
  searchSuppliers: "supplierInsights",
  getSupplier: "companyLookup",
  getSupplierBuyers: "buyerInsights",
  getShipments: "shipments",
  getProducts: "productSearch",
} as const satisfies Record<string, TradeDataCapability>;

export type ProviderOperation = keyof typeof OPERATION_CAPABILITY;

export function supportsOperation(
  capabilities: ProviderCapabilities,
  operation: ProviderOperation,
): boolean {
  return capabilities.operations[OPERATION_CAPABILITY[operation]];
}

/**
 * Declarative provider description, available WITHOUT constructing the
 * adapter.
 *
 * This is what makes health reporting possible for a provider that cannot be
 * built: an unconfigured Volza has no instance, but diagnostics still needs to
 * say which credentials it wants and what it would be able to answer.
 * `create()` is the only part that may throw.
 */
export interface ProviderDescriptor {
  id: string;
  label: string;
  isDemo: boolean;
  /** Credential env var names and whether each is required. Never values. */
  credentials: { envVar: string; required: boolean; description: string }[];
  /** Static capability declaration, identical to the instance's. */
  capabilities: ProviderCapabilities;
  /** Operator-facing notes, e.g. why a capability is currently off. */
  notes: string[];
  /** Official documentation entry point, when one is published. */
  documentationUrl: string | null;
  create(): TradeDataProvider;
}

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 200;

export function resolvePaging(params: PageParams): { page: number; pageSize: number } {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const requested = Math.floor(params.pageSize ?? DEFAULT_PAGE_SIZE);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, requested));
  return { page, pageSize };
}

export function paginate<T>(items: T[], params: PageParams): Paged<T> {
  const { page, pageSize } = resolvePaging(params);
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page,
    pageSize,
    total: items.length,
    hasMore: start + slice.length < items.length,
  };
}
