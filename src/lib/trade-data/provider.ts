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

/** Every capability off. Providers spread this and enable what they support. */
export const NO_CAPABILITIES: ProviderCapabilities = {
  companyImports: false,
  companyExports: false,
  supplierBuyers: false,
  shipmentLevelRecords: false,
  quantities: false,
  declaredValues: false,
  ports: false,
  hsCodes: false,
  taxIdentifiers: false,
  productDiscovery: false,
};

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
