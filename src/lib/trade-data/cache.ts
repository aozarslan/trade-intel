import { getUsageSink, type ProviderUsageEvent } from "./usage";
import type { TradeDataProvider } from "./provider";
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

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

export interface CacheOptions {
  /** Per-entry lifetime. Trade data changes slowly; hours are reasonable. */
  ttlMs?: number;
  maxEntries?: number;
  /** Per-record cost in provider billing units, used for cost estimates. */
  costPerRecord?: number | null;
}

/**
 * Wraps any provider with a TTL cache, in-flight request deduplication and
 * usage accounting.
 *
 * This exists for one reason: commercial trade APIs bill per search and per
 * record. Two components rendering the same company on one page must produce
 * exactly one upstream call. Deduplication is keyed on method + arguments, so
 * concurrent identical calls share a single promise.
 */
export class CachingTradeDataProvider implements TradeDataProvider {
  readonly id: string;
  readonly label: string;
  readonly isDemo: boolean;

  private readonly inner: TradeDataProvider;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly costPerRecord: number | null;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(inner: TradeDataProvider, options: CacheOptions = {}) {
    this.inner = inner;
    this.id = inner.id;
    this.label = inner.label;
    this.isDemo = inner.isDemo;
    this.ttlMs = options.ttlMs ?? 6 * 60 * 60 * 1000;
    this.maxEntries = options.maxEntries ?? 500;
    this.costPerRecord = options.costPerRecord ?? null;
  }

  capabilities(): ProviderCapabilities {
    return this.inner.capabilities();
  }

  coverage(): Promise<CoverageInfo> {
    return this.run("coverage", [], () => this.inner.coverage());
  }

  searchCompanies(params: CompanySearchParams): Promise<Paged<CompanySearchResult>> {
    return this.run("searchCompanies", [params], () => this.inner.searchCompanies(params));
  }

  getCompany(companyId: string): Promise<Company | null> {
    return this.run("getCompany", [companyId], () => this.inner.getCompany(companyId));
  }

  getCompanyImportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.run("getCompanyImportSummary", [companyId, filters], () =>
      this.inner.getCompanyImportSummary(companyId, filters),
    );
  }

  getCompanyExportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.run("getCompanyExportSummary", [companyId, filters], () =>
      this.inner.getCompanyExportSummary(companyId, filters),
    );
  }

  getSuppliers(
    companyId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<SupplierRelationship>> {
    return this.run("getSuppliers", [companyId, filters], () =>
      this.inner.getSuppliers(companyId, filters),
    );
  }

  getBuyers(companyId: string, filters?: TradeFilters & PageParams): Promise<Paged<BuyerRelationship>> {
    return this.run("getBuyers", [companyId, filters], () => this.inner.getBuyers(companyId, filters));
  }

  searchSuppliers(params: SupplierSearchParams): Promise<Paged<SupplierSearchResult>> {
    return this.run("searchSuppliers", [params], () => this.inner.searchSuppliers(params));
  }

  getSupplier(supplierId: string): Promise<Supplier | null> {
    return this.run("getSupplier", [supplierId], () => this.inner.getSupplier(supplierId));
  }

  getSupplierBuyers(
    supplierId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>> {
    return this.run("getSupplierBuyers", [supplierId, filters], () =>
      this.inner.getSupplierBuyers(supplierId, filters),
    );
  }

  getShipments(params: ShipmentSearchParams): Promise<Paged<Shipment>> {
    return this.run("getShipments", [params], () => this.inner.getShipments(params));
  }

  getProducts(params: ProductSearchParams): Promise<Paged<ProductAggregate>> {
    return this.run("getProducts", [params], () => this.inner.getProducts(params));
  }

  /** Drop cached entries, e.g. after a manual resync. */
  invalidate(prefix?: string): void {
    if (!prefix) {
      this.cache.clear();
      return;
    }
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
  }

  private async run<T>(endpoint: string, args: unknown[], call: () => Promise<T>): Promise<T> {
    const key = `${endpoint}:${stableStringify(args)}`;
    const startedAt = new Date().toISOString();

    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      this.report(endpoint, { cacheHit: true, records: countRecords(cached.value), startedAt, status: "ok" });
      return cached.value as T;
    }

    // Deduplicate concurrent identical calls onto one upstream request.
    const pending = this.inFlight.get(key);
    if (pending) {
      this.report(endpoint, { cacheHit: true, records: 0, startedAt, status: "ok" });
      return pending as Promise<T>;
    }

    const promise = call()
      .then((value) => {
        this.set(key, value);
        this.report(endpoint, {
          cacheHit: false,
          records: countRecords(value),
          startedAt,
          status: "ok",
        });
        return value;
      })
      .catch((error: unknown) => {
        this.report(endpoint, {
          cacheHit: false,
          records: 0,
          startedAt,
          status: "error",
          errorCode: error instanceof Error ? error.name : "unknown",
        });
        // Failures are never cached — a transient outage must not stick.
        throw error;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  private set(key: string, value: unknown): void {
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  private report(
    endpoint: string,
    info: {
      cacheHit: boolean;
      records: number;
      startedAt: string;
      status: "ok" | "error";
      errorCode?: string;
    },
  ): void {
    const event: ProviderUsageEvent = {
      provider: this.id,
      endpoint,
      // A cache hit costs no upstream request; that is the whole point.
      requestCount: info.cacheHit ? 0 : 1,
      recordCount: info.records,
      costEstimate:
        info.cacheHit || this.costPerRecord === null ? null : this.costPerRecord * info.records,
      cacheHit: info.cacheHit,
      startedAt: info.startedAt,
      completedAt: new Date().toISOString(),
      status: info.status,
      errorCode: info.errorCode ?? null,
    };
    void getUsageSink().record(event);
  }
}

function countRecords(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (Array.isArray(value)) return value.length;
  if (typeof value === "object" && "items" in value && Array.isArray((value as { items: unknown[] }).items)) {
    return (value as { items: unknown[] }).items.length;
  }
  return 1;
}

/** Key-order-independent serialization so equivalent params share a cache key. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}
