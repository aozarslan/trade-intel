import { compareCompanyNames } from "@/lib/normalize/company";
import { foldToAscii } from "@/lib/normalize/text";
import {
  buildBuyerRelationships,
  buildSupplierRelationships,
  countryShares,
  distinctCount,
  productAggregates,
  shipmentDates,
  summarizeShipments,
} from "@/lib/trade-data/aggregate";
import { ProviderError } from "@/lib/trade-data/errors";
import {
  paginate,
  resolvePaging,
  type ProviderDescriptor,
  type TradeDataProvider,
} from "@/lib/trade-data/provider";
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
  TradeDirection,
  TradeEntity,
  TradeFilters,
  TradeSummary,
} from "@/lib/trade-data/types";
import { BUYERS, DATASET_META, ENTITIES, findEntity, SHIPMENTS, SUPPLIERS } from "./dataset";

/**
 * Development/demo provider backed by a synthetic dataset.
 *
 * It computes every figure from the generated shipment records — nothing is a
 * hardcoded headline number — so the aggregation path the real providers will
 * use is exercised from day one. `isDemo` is true, which makes the UI render a
 * persistent "DEMO DATA" banner.
 */
/**
 * The mock provider answers every operation, so the contract suite exercises
 * the full interface. `taxIdentifiers` and `companyContacts` are deliberately
 * off: real customs feeds frequently withhold both, and leaving them off keeps
 * the "not exposed by this provider" UI path exercised in development.
 */
export const MOCK_CAPABILITIES: ProviderCapabilities = {
  operations: {
    companySearch: true,
    companyLookup: true,
    importSummary: true,
    exportSummary: true,
    supplierInsights: true,
    buyerInsights: true,
    shipments: true,
    productSearch: true,
    hsCodeSearch: true,
    companyContacts: false,
    countryFilters: true,
  },
  fields: {
    quantities: true,
    declaredValues: true,
    ports: true,
    hsCodes: true,
    taxIdentifiers: false,
    contactDetails: false,
    shipmentLevelRecords: true,
  },
};

export class MockTradeDataProvider implements TradeDataProvider {
  readonly id = "mock";
  readonly label = "Demo dataset (synthetic)";
  readonly isDemo = true;

  capabilities(): ProviderCapabilities {
    return MOCK_CAPABILITIES;
  }

  async coverage(): Promise<CoverageInfo> {
    return {
      source: this.id,
      sourceLabel: this.label,
      lastSyncedAt: DATASET_META.lastSyncedAt,
      dateRange: { from: DATASET_META.dateRange.from, to: DATASET_META.dateRange.to },
      limitations: [
        "Synthetic records generated for development. Not customs data.",
        "Company names, suppliers, quantities and values are invented.",
        "Tax identifiers are not exposed by this provider.",
      ],
      isDemoData: true,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Companies                                                         */
  /* ---------------------------------------------------------------- */

  async searchCompanies(params: CompanySearchParams): Promise<Paged<CompanySearchResult>> {
    const direction: TradeDirection = params.direction ?? "import";

    let candidates = BUYERS.filter((entity) => shipmentsFor(entity.id, direction).length > 0);

    if (params.countryIds?.length) {
      const wanted = new Set(params.countryIds);
      candidates = candidates.filter((entity) => wanted.has(entity.country.id));
    }
    if (params.industries?.length) {
      const wanted = new Set(params.industries.map(foldToAscii));
      candidates = candidates.filter(
        (entity) => entity.industry && wanted.has(foldToAscii(entity.industry)),
      );
    }

    const rows: CompanySearchResult[] = [];

    for (const entity of candidates) {
      const matchScore = scoreEntityAgainstQuery(entity, params.query);
      if (matchScore === null) continue;

      let shipments = shipmentsFor(entity.id, direction);
      shipments = applyFilters(shipments, {
        dateRange: params.dateRange,
        hsCodes: params.hsCodes,
        productQuery: params.productQuery,
      });

      if (params.counterpartyCountryIds?.length) {
        const wanted = new Set(params.counterpartyCountryIds);
        shipments = shipments.filter((shipment) => {
          const counterparty =
            direction === "import" ? shipment.originCountry : shipment.destinationCountry;
          return counterparty ? wanted.has(counterparty.id) : false;
        });
      }

      // A filter that removes every record means the company does not match.
      const hasActiveTradeFilter = Boolean(
        params.dateRange ||
          params.hsCodes?.length ||
          params.productQuery ||
          params.counterpartyCountryIds?.length,
      );
      if (hasActiveTradeFilter && shipments.length === 0) continue;

      const importShipments = direction === "import" ? shipments : shipmentsFor(entity.id, "import");
      const shares = countryShares(importShipments, "origin");

      rows.push({
        company: entity,
        importShipmentCount: importShipments.length,
        exportShipmentCount: shipmentsFor(entity.id, "export").length,
        supplierCount: distinctCount(importShipments, (shipment) => shipment.supplier.id),
        topSourceCountry: shares[0]?.country ?? null,
        lastShipmentDate: shipmentDates.max(shipments.map((shipment) => shipment.shipmentDate)),
        matchScore,
      });
    }

    sortCompanyResults(rows, params);
    return paginate(rows, params);
  }

  async getCompany(companyId: string): Promise<Company | null> {
    return findEntity(companyId);
  }

  async getCompanyImportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.summary(companyId, "import", filters);
  }

  async getCompanyExportSummary(companyId: string, filters?: TradeFilters): Promise<TradeSummary | null> {
    return this.summary(companyId, "export", filters);
  }

  private async summary(
    entityId: string,
    direction: TradeDirection,
    filters?: TradeFilters,
  ): Promise<TradeSummary | null> {
    const entity = findEntity(entityId);
    if (!entity) return null;

    const shipments = applyFilters(shipmentsFor(entityId, direction), filters);
    return summarizeShipments(entityId, direction, shipments, await this.coverage());
  }

  /* ---------------------------------------------------------------- */
  /* Relationships                                                     */
  /* ---------------------------------------------------------------- */

  async getSuppliers(
    companyId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<SupplierRelationship>> {
    const shipments = applyFilters(shipmentsFor(companyId, "import"), filters);
    let rows = buildSupplierRelationships(shipments, findEntity);

    if (filters?.countryIds?.length) {
      const wanted = new Set(filters.countryIds);
      rows = rows.filter((row) => wanted.has(row.supplier.country.id));
    }
    if (filters?.minShipments) {
      const min = filters.minShipments;
      rows = rows.filter((row) => row.shipmentCount >= min);
    }

    return paginate(rows, filters ?? {});
  }

  async getBuyers(
    companyId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>> {
    const shipments = applyFilters(shipmentsFor(companyId, "export"), filters);
    return paginate(filterBuyerRows(buildBuyerRelationships(shipments, findEntity), filters), filters ?? {});
  }

  async searchSuppliers(params: SupplierSearchParams): Promise<Paged<SupplierSearchResult>> {
    let candidates = SUPPLIERS;
    if (params.countryIds?.length) {
      const wanted = new Set(params.countryIds);
      candidates = candidates.filter((entity) => wanted.has(entity.country.id));
    }

    const rows: SupplierSearchResult[] = [];
    for (const supplier of candidates) {
      const matchScore = scoreEntityAgainstQuery(supplier, params.query);
      if (matchScore === null) continue;

      let shipments = applyFilters(shipmentsFor(supplier.id, "export"), {
        dateRange: params.dateRange,
        hsCodes: params.hsCodes,
        productQuery: params.productQuery,
      });
      if (params.buyerCountryIds?.length) {
        const wanted = new Set(params.buyerCountryIds);
        shipments = shipments.filter((shipment) =>
          shipment.destinationCountry ? wanted.has(shipment.destinationCountry.id) : false,
        );
      }

      const hasActiveTradeFilter = Boolean(
        params.dateRange || params.hsCodes?.length || params.productQuery || params.buyerCountryIds?.length,
      );
      if (hasActiveTradeFilter && shipments.length === 0) continue;

      rows.push({
        supplier,
        shipmentCount: shipments.length,
        buyerCount: distinctCount(shipments, (shipment) => shipment.buyer.id),
        topProducts: productAggregates(shipments)
          .slice(0, 3)
          .map((product) => product.label),
        buyerCountries: countryShares(shipments, "destination").map((share) => share.country),
        lastShipmentDate: shipmentDates.max(shipments.map((s) => s.shipmentDate)),
        matchScore,
      });
    }

    sortSupplierResults(rows, params);
    return paginate(rows, params);
  }

  async getSupplier(supplierId: string): Promise<Supplier | null> {
    return findEntity(supplierId);
  }

  async getSupplierBuyers(
    supplierId: string,
    filters?: TradeFilters & PageParams,
  ): Promise<Paged<BuyerRelationship>> {
    const shipments = applyFilters(shipmentsFor(supplierId, "export"), filters);
    return paginate(filterBuyerRows(buildBuyerRelationships(shipments, findEntity), filters), filters ?? {});
  }

  /* ---------------------------------------------------------------- */
  /* Shipments & products                                              */
  /* ---------------------------------------------------------------- */

  async getShipments(params: ShipmentSearchParams): Promise<Paged<Shipment>> {
    let shipments = SHIPMENTS;

    if (params.buyerId) shipments = shipments.filter((s) => s.buyer.id === params.buyerId);
    if (params.supplierId) shipments = shipments.filter((s) => s.supplier.id === params.supplierId);
    if (params.originCountryIds?.length) {
      const wanted = new Set(params.originCountryIds);
      shipments = shipments.filter((s) => (s.originCountry ? wanted.has(s.originCountry.id) : false));
    }
    if (params.destinationCountryIds?.length) {
      const wanted = new Set(params.destinationCountryIds);
      shipments = shipments.filter((s) =>
        s.destinationCountry ? wanted.has(s.destinationCountry.id) : false,
      );
    }

    shipments = applyFilters(shipments, params);
    shipments = sortShipments(shipments, params);
    return paginate(shipments, params);
  }

  async getProducts(params: ProductSearchParams): Promise<Paged<ProductAggregate>> {
    let shipments = applyFilters(SHIPMENTS, {
      dateRange: params.dateRange,
      hsCodes: params.hsCodes,
      productQuery: params.query,
    });

    if (params.buyerCountryIds?.length) {
      const wanted = new Set(params.buyerCountryIds);
      shipments = shipments.filter((s) =>
        s.destinationCountry ? wanted.has(s.destinationCountry.id) : false,
      );
    }
    if (params.supplierCountryIds?.length) {
      const wanted = new Set(params.supplierCountryIds);
      shipments = shipments.filter((s) => (s.originCountry ? wanted.has(s.originCountry.id) : false));
    }

    let products = productAggregates(shipments);
    if (params.categories?.length) {
      const wanted = new Set(params.categories.map(foldToAscii));
      products = products.filter((p) => p.category && wanted.has(foldToAscii(p.category)));
    }

    return paginate(products, params);
  }
}

/* ------------------------------------------------------------------ */
/* Internals                                                           */
/* ------------------------------------------------------------------ */

const importIndex = new Map<string, Shipment[]>();
const exportIndex = new Map<string, Shipment[]>();
for (const shipment of SHIPMENTS) {
  push(importIndex, shipment.buyer.id, shipment);
  push(exportIndex, shipment.supplier.id, shipment);
}
function push(index: Map<string, Shipment[]>, key: string, shipment: Shipment): void {
  const list = index.get(key);
  if (list) list.push(shipment);
  else index.set(key, [shipment]);
}

function shipmentsFor(entityId: string, direction: TradeDirection): Shipment[] {
  const index = direction === "import" ? importIndex : exportIndex;
  return index.get(entityId) ?? [];
}

function filterBuyerRows(
  rows: BuyerRelationship[],
  filters?: TradeFilters,
): BuyerRelationship[] {
  let out = rows;
  if (filters?.countryIds?.length) {
    const wanted = new Set(filters.countryIds);
    out = out.filter((row) => wanted.has(row.buyer.country.id));
  }
  if (filters?.minShipments) {
    const min = filters.minShipments;
    out = out.filter((row) => row.shipmentCount >= min);
  }
  return out;
}

function applyFilters(shipments: Shipment[], filters?: TradeFilters): Shipment[] {
  if (!filters) return shipments;
  let result = shipments;

  const from = filters.dateRange?.from;
  const to = filters.dateRange?.to;
  if (from) result = result.filter((s) => s.shipmentDate !== null && s.shipmentDate >= from);
  if (to) result = result.filter((s) => s.shipmentDate !== null && s.shipmentDate <= to);

  if (filters.hsCodes?.length) {
    // Prefix match so "8708" selects every 8708.xx heading.
    const prefixes = filters.hsCodes.map((code) => code.replace(/\./g, ""));
    result = result.filter((s) => {
      if (!s.hsCode) return false;
      const flat = s.hsCode.replace(/\./g, "");
      return prefixes.some((prefix) => flat.startsWith(prefix));
    });
  }

  if (filters.productQuery) {
    const needle = foldToAscii(filters.productQuery);
    result = result.filter((s) => {
      const haystack = foldToAscii(`${s.productDescription} ${s.normalizedProduct ?? ""}`);
      return haystack.includes(needle);
    });
  }

  if (filters.supplierIds?.length) {
    const wanted = new Set(filters.supplierIds);
    result = result.filter((s) => wanted.has(s.supplier.id));
  }
  if (filters.buyerIds?.length) {
    const wanted = new Set(filters.buyerIds);
    result = result.filter((s) => wanted.has(s.buyer.id));
  }

  return result;
}

/**
 * Returns null when the entity is not a plausible match for the query.
 * An empty query matches everything at score 1 (browse mode).
 */
function scoreEntityAgainstQuery(entity: TradeEntity, query?: string): number | null {
  const trimmed = query?.trim();
  if (!trimmed) return 1;

  const needle = foldToAscii(trimmed);
  const haystacks = [entity.legalName, ...entity.aliases, entity.industry ?? "", entity.city ?? ""];

  // Substring hit on any known name is a strong, cheap signal.
  for (const haystack of haystacks) {
    if (foldToAscii(haystack).includes(needle)) return 1;
  }

  // Otherwise fall back to fuzzy company-name comparison across aliases.
  let best = 0;
  for (const name of [entity.legalName, ...entity.aliases]) {
    const match = compareCompanyNames(trimmed, name);
    if (match.score > best) best = match.score;
  }
  return best >= 0.65 ? best : null;
}

function sortCompanyResults(rows: CompanySearchResult[], params: CompanySearchParams): void {
  const dir = params.sortDirection === "asc" ? 1 : -1;
  const by = params.sortBy ?? "relevance";
  rows.sort((a, b) => {
    switch (by) {
      case "shipments":
        return dir * ((a.importShipmentCount ?? 0) - (b.importShipmentCount ?? 0));
      case "suppliers":
        return dir * ((a.supplierCount ?? 0) - (b.supplierCount ?? 0));
      case "lastShipment":
        return dir * (a.lastShipmentDate ?? "").localeCompare(b.lastShipmentDate ?? "");
      case "name":
        return -dir * a.company.legalName.localeCompare(b.company.legalName, "tr");
      default:
        return (
          b.matchScore - a.matchScore ||
          (b.importShipmentCount ?? 0) - (a.importShipmentCount ?? 0)
        );
    }
  });
}

function sortSupplierResults(rows: SupplierSearchResult[], params: SupplierSearchParams): void {
  const dir = params.sortDirection === "asc" ? 1 : -1;
  const by = params.sortBy ?? "relevance";
  rows.sort((a, b) => {
    switch (by) {
      case "shipments":
        return dir * ((a.shipmentCount ?? 0) - (b.shipmentCount ?? 0));
      case "buyers":
        return dir * ((a.buyerCount ?? 0) - (b.buyerCount ?? 0));
      case "lastShipment":
        return dir * (a.lastShipmentDate ?? "").localeCompare(b.lastShipmentDate ?? "");
      case "name":
        return -dir * a.supplier.legalName.localeCompare(b.supplier.legalName, "tr");
      default:
        return b.matchScore - a.matchScore || (b.shipmentCount ?? 0) - (a.shipmentCount ?? 0);
    }
  });
}

function sortShipments(shipments: Shipment[], params: ShipmentSearchParams): Shipment[] {
  const dir = params.sortDirection === "asc" ? 1 : -1;
  const by = params.sortBy ?? "date";
  const sorted = [...shipments];
  sorted.sort((a, b) => {
    switch (by) {
      case "quantity":
        // Records without a quantity sink to the bottom rather than reading 0.
        return dir * ((a.quantity ?? -1) - (b.quantity ?? -1));
      case "value":
        return dir * ((a.declaredValue ?? -1) - (b.declaredValue ?? -1));
      default:
        return dir * (a.shipmentDate ?? "").localeCompare(b.shipmentDate ?? "");
    }
  });
  return sorted;
}

/** Exposed for the integration-test harness in scripts/validate-provider.ts. */
export const MOCK_ENTITY_COUNT = { buyers: BUYERS.length, suppliers: SUPPLIERS.length, entities: ENTITIES.length };

export function assertMockAvailable(): void {
  if (SHIPMENTS.length === 0) {
    throw new ProviderError("bad_response", "mock", "Mock dataset failed to generate any shipments.");
  }
}

const paging = resolvePaging;
export { paging as resolveMockPaging };

/**
 * Declarative description. The mock provider needs no credentials, which is
 * what makes the whole application runnable with no accounts and no keys.
 */
export const mockProviderDescriptor: ProviderDescriptor = {
  id: "mock",
  label: "Demo dataset (synthetic)",
  isDemo: true,
  credentials: [],
  capabilities: MOCK_CAPABILITIES,
  notes: [
    "Synthetic dataset. Every company, supplier, quantity and value is invented.",
    "Tax identifiers and contact details are intentionally not exposed, to keep the unsupported-field UI path exercised.",
  ],
  documentationUrl: null,
  create: () => new MockTradeDataProvider(),
};
