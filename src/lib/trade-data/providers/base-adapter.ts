import { ProviderError } from "@/lib/trade-data/errors";
import { NO_CAPABILITIES, type TradeDataProvider } from "@/lib/trade-data/provider";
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
} from "@/lib/trade-data/types";

/**
 * Base for real commercial adapters.
 *
 * Every operation throws `not_supported` until the subclass overrides it with
 * a verified mapping against that provider's documented contract. This is
 * deliberate: an unmapped endpoint must fail loudly and render an honest empty
 * state, never return a plausible-looking guess. See docs/PROVIDER_INTEGRATION.md
 * for the checklist a subclass must satisfy before an override is considered done.
 */
export abstract class UnmappedTradeDataProvider implements TradeDataProvider {
  abstract readonly id: string;
  abstract readonly label: string;
  readonly isDemo = false;

  capabilities(): ProviderCapabilities {
    return { ...NO_CAPABILITIES };
  }

  abstract coverage(): Promise<CoverageInfo>;

  /** Async callers get a rejected promise, not a synchronous throw. */
  protected unsupported(operation: string): never {
    throw ProviderError.notSupported(this.id, operation);
  }

  async searchCompanies(_params: CompanySearchParams): Promise<Paged<CompanySearchResult>> {
    return this.unsupported("searchCompanies");
  }
  async getCompany(_companyId: string): Promise<Company | null> {
    return this.unsupported("getCompany");
  }
  async getCompanyImportSummary(_companyId: string, _filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.unsupported("getCompanyImportSummary");
  }
  async getCompanyExportSummary(_companyId: string, _filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.unsupported("getCompanyExportSummary");
  }
  async getSuppliers(
    _companyId: string,
    _filters?: TradeFilters & PageParams,
  ): Promise<Paged<SupplierRelationship>> {
    return this.unsupported("getSuppliers");
  }
  async getBuyers(_companyId: string, _filters?: TradeFilters & PageParams): Promise<Paged<BuyerRelationship>> {
    return this.unsupported("getBuyers");
  }
  async searchSuppliers(_params: SupplierSearchParams): Promise<Paged<SupplierSearchResult>> {
    return this.unsupported("searchSuppliers");
  }
  async getSupplier(_supplierId: string): Promise<Supplier | null> {
    return this.unsupported("getSupplier");
  }
  async getSupplierBuyers(
    _supplierId: string,
    _filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>> {
    return this.unsupported("getSupplierBuyers");
  }
  async getShipments(_params: ShipmentSearchParams): Promise<Paged<Shipment>> {
    return this.unsupported("getShipments");
  }
  async getProducts(_params: ProductSearchParams): Promise<Paged<ProductAggregate>> {
    return this.unsupported("getProducts");
  }
}
