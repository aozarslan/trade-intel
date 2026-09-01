import { beforeEach, describe, expect, it } from "vitest";
import { CachingTradeDataProvider } from "@/lib/trade-data/cache";
import { ProviderError } from "@/lib/trade-data/errors";
import { paginate, resolvePaging } from "@/lib/trade-data/provider";
import { MockTradeDataProvider } from "@/lib/trade-data/providers/mock";
import { SHIPMENTS } from "@/lib/trade-data/providers/mock/dataset";
import { UnmappedTradeDataProvider } from "@/lib/trade-data/providers/base-adapter";
import {
  setRequestLogSink,
  usageTotals,
  type ProviderRequestLogEntry,
  type RequestLogSink,
} from "@/lib/trade-data/usage";
import type { CoverageInfo } from "@/lib/trade-data/types";

const provider = new MockTradeDataProvider();

describe("mock provider contract", () => {
  it("reports itself as demo data so the UI can label it", async () => {
    expect(provider.isDemo).toBe(true);
    const coverage = await provider.coverage();
    expect(coverage.isDemoData).toBe(true);
    expect(coverage.limitations.length).toBeGreaterThan(0);
  });

  it("ships a dataset that meets the documented minimum shape", async () => {
    const companies = await provider.searchCompanies({ pageSize: 200 });
    const suppliers = await provider.searchSuppliers({ pageSize: 200 });
    const products = await provider.getProducts({ pageSize: 200 });

    expect(companies.total ?? 0).toBeGreaterThanOrEqual(10);
    expect(suppliers.total ?? 0).toBeGreaterThanOrEqual(10);
    expect(products.total ?? 0).toBeGreaterThanOrEqual(20);
    expect(SHIPMENTS.length).toBeGreaterThanOrEqual(30);

    const countries = new Set(suppliers.items.map((row) => row.supplier.country.id));
    expect(countries.size).toBeGreaterThanOrEqual(4);
  });

  it("covers more than one industry, proving nothing is automotive-specific", async () => {
    const products = await provider.getProducts({ pageSize: 200 });
    const categories = new Set(products.items.map((product) => product.category).filter(Boolean));
    expect(categories.has("Automotive Spare Parts")).toBe(true);
    expect([...categories].some((category) => category?.startsWith("Food"))).toBe(true);
  });

  it("never emits duplicate shipment source ids", () => {
    const sourceIds = SHIPMENTS.map((shipment) => shipment.provenance.sourceId);
    expect(new Set(sourceIds).size).toBe(sourceIds.length);
  });

  it("attaches provenance to every shipment", () => {
    for (const shipment of SHIPMENTS.slice(0, 50)) {
      expect(shipment.provenance.source).toBe("mock");
      expect(shipment.provenance.sourceId).toBeTruthy();
      expect(shipment.provenance.lastSyncedAt).toBeTruthy();
    }
  });

  it("leaves unavailable quantities and values as null, never zero", () => {
    const missingQuantity = SHIPMENTS.filter((shipment) => shipment.quantity === null);
    const missingValue = SHIPMENTS.filter((shipment) => shipment.declaredValue === null);
    expect(missingQuantity.length).toBeGreaterThan(0);
    expect(missingValue.length).toBeGreaterThan(0);
    for (const shipment of missingQuantity) {
      expect(shipment.quantityUnit).toBeNull();
    }
    for (const shipment of missingValue) {
      expect(shipment.currency).toBeNull();
    }
  });
});

describe("company summary aggregation", () => {
  it("derives every headline figure from the underlying records", async () => {
    const companies = await provider.searchCompanies({ pageSize: 1, sortBy: "shipments" });
    const companyId = companies.items[0].company.id;

    const summary = await provider.getCompanyImportSummary(companyId);
    const shipments = await provider.getShipments({ buyerId: companyId, pageSize: 500 });
    const suppliers = await provider.getSuppliers(companyId, { pageSize: 100 });

    expect(summary?.shipmentCount).toBe(shipments.total);
    expect(summary?.counterpartyCount).toBe(suppliers.total);

    const shareTotal = summary!.countryShares.reduce((sum, share) => sum + share.sharePct, 0);
    expect(shareTotal).toBeGreaterThan(99.9);
    expect(shareTotal).toBeLessThan(100.1);

    const supplierShipmentSum = suppliers.items.reduce((sum, row) => sum + row.shipmentCount, 0);
    expect(supplierShipmentSum).toBe(shipments.total);
  });

  it("builds company-supplier edges that reconcile with the shipment records", async () => {
    const companies = await provider.searchCompanies({ pageSize: 5, sortBy: "shipments" });
    for (const row of companies.items) {
      const suppliers = await provider.getSuppliers(row.company.id, { pageSize: 100 });
      for (const relationship of suppliers.items) {
        const edgeShipments = await provider.getShipments({
          buyerId: row.company.id,
          supplierId: relationship.supplier.id,
          pageSize: 500,
        });
        expect(relationship.shipmentCount).toBe(edgeShipments.total);
        expect(relationship.lastShipmentDate).toBe(
          edgeShipments.items
            .map((shipment) => shipment.shipmentDate)
            .filter((date): date is string => date !== null)
            .sort()
            .at(-1) ?? null,
        );
      }
    }
  });

  it("answers 'who else buys from this supplier' consistently in both directions", async () => {
    const suppliers = await provider.searchSuppliers({ pageSize: 1, sortBy: "shipments" });
    const supplierId = suppliers.items[0].supplier.id;
    const buyers = await provider.getSupplierBuyers(supplierId, { pageSize: 100 });

    expect(buyers.items.length).toBeGreaterThan(1);

    for (const buyerRow of buyers.items) {
      const reverse = await provider.getSuppliers(buyerRow.buyer.id, { pageSize: 100 });
      const edge = reverse.items.find((row) => row.supplier.id === supplierId);
      expect(edge?.shipmentCount).toBe(buyerRow.shipmentCount);
    }
  });
});

describe("filtering", () => {
  it("applies HS code prefixes across full headings", async () => {
    const filtered = await provider.getShipments({ hsCodes: ["8708"], pageSize: 500 });
    expect(filtered.items.length).toBeGreaterThan(0);
    for (const shipment of filtered.items) {
      expect(shipment.hsCode?.replace(".", "")).toMatch(/^8708/);
    }
  });

  it("filters shipments by date range inclusively", async () => {
    const filtered = await provider.getShipments({
      dateRange: { from: "2025-01-01", to: "2025-06-30" },
      pageSize: 500,
    });
    expect(filtered.items.length).toBeGreaterThan(0);
    for (const shipment of filtered.items) {
      expect(shipment.shipmentDate! >= "2025-01-01").toBe(true);
      expect(shipment.shipmentDate! <= "2025-06-30").toBe(true);
    }
  });

  it("matches product keywords with Turkish-insensitive folding", async () => {
    const filtered = await provider.getShipments({ productQuery: "BRAKE chamber", pageSize: 500 });
    expect(filtered.items.length).toBeGreaterThan(0);
    for (const shipment of filtered.items) {
      expect(shipment.productDescription.toLowerCase()).toContain("brake");
    }
  });

  it("drops companies whose records are entirely excluded by a filter", async () => {
    const unfiltered = await provider.searchCompanies({ pageSize: 200 });
    const filtered = await provider.searchCompanies({ pageSize: 200, hsCodes: ["2002"] });
    expect(filtered.total!).toBeLessThan(unfiltered.total!);
    expect(filtered.total!).toBeGreaterThan(0);
  });

  it("returns an empty page rather than an error for an impossible filter", async () => {
    const filtered = await provider.getShipments({ hsCodes: ["9999"], pageSize: 50 });
    expect(filtered.items).toHaveLength(0);
    expect(filtered.total).toBe(0);
    expect(filtered.hasMore).toBe(false);
  });
});

describe("pagination", () => {
  it("clamps page and pageSize into the supported range", () => {
    expect(resolvePaging({ page: 0, pageSize: 0 })).toEqual({ page: 1, pageSize: 1 });
    expect(resolvePaging({ pageSize: 10_000 }).pageSize).toBe(200);
    expect(resolvePaging({})).toEqual({ page: 1, pageSize: 25 });
  });

  it("slices without overlap and reports hasMore correctly", () => {
    const items = Array.from({ length: 7 }, (_, index) => index);
    const first = paginate(items, { page: 1, pageSize: 3 });
    const second = paginate(items, { page: 2, pageSize: 3 });
    const third = paginate(items, { page: 3, pageSize: 3 });

    expect(first.items).toEqual([0, 1, 2]);
    expect(second.items).toEqual([3, 4, 5]);
    expect(third.items).toEqual([6]);
    expect(first.hasMore).toBe(true);
    expect(third.hasMore).toBe(false);
    expect(third.total).toBe(7);
  });

  it("paginates provider results without dropping or repeating records", async () => {
    const all = await provider.getShipments({ pageSize: 200, sortBy: "date" });
    const pageOne = await provider.getShipments({ page: 1, pageSize: 50, sortBy: "date" });
    const pageTwo = await provider.getShipments({ page: 2, pageSize: 50, sortBy: "date" });

    const combined = [...pageOne.items, ...pageTwo.items].map((shipment) => shipment.id);
    expect(new Set(combined).size).toBe(combined.length);
    expect(combined).toEqual(all.items.slice(0, 100).map((shipment) => shipment.id));
  });
});

describe("unmapped adapter behaviour", () => {
  class StubAdapter extends UnmappedTradeDataProvider {
    readonly id = "stub";
    readonly label = "Stub";
    async coverage(): Promise<CoverageInfo> {
      return {
        source: "stub",
        sourceLabel: "Stub",
        lastSyncedAt: null,
        dateRange: null,
        limitations: [],
        isDemoData: false,
      };
    }
  }

  it("fails loudly instead of returning invented data", async () => {
    const stub = new StubAdapter();
    await expect(stub.searchCompanies({})).rejects.toBeInstanceOf(ProviderError);
    await expect(stub.getShipments({})).rejects.toMatchObject({ code: "not_supported" });
  });

  it("reports no capabilities until an operation is actually mapped", () => {
    const capabilities = new StubAdapter().capabilities();
    const flags = [
      ...Object.values(capabilities.operations),
      ...Object.values(capabilities.fields),
    ];
    expect(flags.every((value) => value === false)).toBe(true);
  });
});

describe("caching and cost control", () => {
  let events: ProviderRequestLogEntry[];

  beforeEach(() => {
    events = [];
    const sink: RequestLogSink = {
      record: (entry) => {
        events.push(entry);
      },
      snapshot: () => events,
      clear: () => {
        events = [];
      },
    };
    setRequestLogSink(sink);
  });

  it("serves a repeated identical call from cache without a second upstream request", async () => {
    let upstreamCalls = 0;
    const counting = new MockTradeDataProvider();
    const original = counting.searchCompanies.bind(counting);
    counting.searchCompanies = async (params) => {
      upstreamCalls += 1;
      return original(params);
    };

    const cached = new CachingTradeDataProvider(counting, { ttlMs: 60_000 });
    await cached.searchCompanies({ query: "otomotiv" });
    await cached.searchCompanies({ query: "otomotiv" });

    expect(upstreamCalls).toBe(1);
    expect(events.filter((event) => event.cacheHit)).toHaveLength(1);
  });

  it("treats reordered params as the same request", async () => {
    let upstreamCalls = 0;
    const counting = new MockTradeDataProvider();
    const original = counting.getShipments.bind(counting);
    counting.getShipments = async (params) => {
      upstreamCalls += 1;
      return original(params);
    };

    const cached = new CachingTradeDataProvider(counting, { ttlMs: 60_000 });
    await cached.getShipments({ page: 1, pageSize: 10 });
    await cached.getShipments({ pageSize: 10, page: 1 });

    expect(upstreamCalls).toBe(1);
  });

  it("deduplicates concurrent identical calls onto one upstream request", async () => {
    let upstreamCalls = 0;
    const counting = new MockTradeDataProvider();
    const original = counting.searchSuppliers.bind(counting);
    counting.searchSuppliers = async (params) => {
      upstreamCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return original(params);
    };

    const cached = new CachingTradeDataProvider(counting, { ttlMs: 60_000 });
    await Promise.all([
      cached.searchSuppliers({ query: "ningbo" }),
      cached.searchSuppliers({ query: "ningbo" }),
      cached.searchSuppliers({ query: "ningbo" }),
    ]);

    expect(upstreamCalls).toBe(1);
  });

  it("does not cache failures", async () => {
    let attempts = 0;
    const failing = new MockTradeDataProvider();
    failing.getCompany = async (id) => {
      attempts += 1;
      if (attempts === 1) throw new ProviderError("unavailable", "mock", "boom");
      return { id } as never;
    };

    const cached = new CachingTradeDataProvider(failing, { ttlMs: 60_000 });
    await expect(cached.getCompany("c-anadolu-aks")).rejects.toBeInstanceOf(ProviderError);
    await expect(cached.getCompany("c-anadolu-aks")).resolves.toBeTruthy();
    expect(attempts).toBe(2);
  });

  it("accrues usage totals per provider", async () => {
    const cached = new CachingTradeDataProvider(new MockTradeDataProvider(), { ttlMs: 60_000 });
    await cached.searchCompanies({ pageSize: 5 });
    const totals = usageTotals();
    expect(totals[0]?.provider).toBe("mock");
    expect(totals[0]?.requests).toBe(1);
    expect(totals[0]?.records).toBe(5);
  });
});
