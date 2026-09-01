import { describe, expect, it } from "vitest";
import {
  buildSupplierRelationships,
  countryShares,
  dedupeShipments,
  productAggregates,
  summarizeShipments,
} from "@/lib/trade-data/aggregate";
import { normalizeCompanyName } from "@/lib/normalize/company";
import { classifyProduct } from "@/lib/normalize/product";
import {
  companySearchResultSchema,
  pagedSchema,
  productAggregateSchema,
  shipmentSchema,
  supplierRelationshipSchema,
  tradeEntitySchema,
  tradeSummarySchema,
} from "@/lib/trade-data/schema";
import type { CoverageInfo, Shipment, TradeEntity } from "@/lib/trade-data/types";

import shipmentsFixture from "../fixtures/contract/shipments.json";
import entitiesFixture from "../fixtures/contract/entities.json";
import supplierListFixture from "../fixtures/contract/supplier-list.json";
import productGroupingFixture from "../fixtures/contract/product-grouping.json";
import importSummaryFixture from "../fixtures/contract/import-summary.json";
import companySearchFixture from "../fixtures/contract/company-search.json";

/**
 * Provider-independent verification of the normalization and aggregation
 * layer.
 *
 * The fixtures are hand-computed expectations, not snapshots of this code's
 * own output, so they act as a specification: if the aggregation rules change,
 * these fail. They are also the target a real Volza or TradeAtlas mapping must
 * hit — an adapter maps payloads to `Shipment[]` and everything below is
 * shared, so a mapping that produces this shape inherits verified behaviour.
 *
 * Nothing here encodes any real company's trade results.
 */
const SHIPMENTS = shipmentsFixture.items as unknown as Shipment[];
const ENTITIES = [...entitiesFixture.companies, ...entitiesFixture.suppliers] as unknown as TradeEntity[];
const resolve = (id: string): TradeEntity | null =>
  ENTITIES.find((entity) => entity.id === id) ?? null;

const COVERAGE: CoverageInfo = {
  source: "fixture",
  sourceLabel: "Contract fixture",
  lastSyncedAt: "2026-01-01T00:00:00.000Z",
  dateRange: { from: "2025-01-15", to: "2025-08-02" },
  limitations: ["Synthetic fixture used for contract verification."],
  isDemoData: true,
};

describe("fixture integrity", () => {
  it("every shipment matches the domain schema", () => {
    for (const shipment of SHIPMENTS) {
      expect(() => shipmentSchema.parse(shipment)).not.toThrow();
    }
  });

  it("every entity matches the domain schema", () => {
    for (const entity of ENTITIES) {
      expect(() => tradeEntitySchema.parse(entity)).not.toThrow();
    }
  });

  it("the declared normalized names are what the normalizer actually produces", () => {
    for (const entity of ENTITIES) {
      expect(normalizeCompanyName(entity.legalName).normalized).toBe(entity.normalizedName);
    }
  });

  it("keeps source ids unique, so nothing is double-counted", () => {
    const ids = SHIPMENTS.map((shipment) => shipment.provenance.sourceId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("exercises the undisclosed-field paths it claims to", () => {
    expect(SHIPMENTS.some((s) => s.quantity === null)).toBe(true);
    expect(SHIPMENTS.some((s) => s.declaredValue === null)).toBe(true);
    expect(SHIPMENTS.some((s) => s.portOfOrigin === null)).toBe(true);
    expect(SHIPMENTS.some((s) => s.hsCode === null)).toBe(true);
    expect(SHIPMENTS.some((s) => s.normalizedProduct === null)).toBe(true);
  });
});

describe("product grouping", () => {
  const groups = productAggregates(SHIPMENTS);

  it("produces the expected groups, in the expected order", () => {
    expect(groups.map((group) => group.label)).toEqual(
      productGroupingFixture.groups.map((group) => group.label),
    );
  });

  it("matches every hand-computed group figure", () => {
    for (const [index, expected] of productGroupingFixture.groups.entries()) {
      const actual = groups[index];
      expect(actual.normalizedLabel).toBe(expected.normalizedLabel);
      expect(actual.hsCode).toBe(expected.hsCode);
      expect(actual.shipmentCount).toBe(expected.shipmentCount);
      expect(actual.sharePct).toBe(expected.sharePct);
      expect(actual.totalQuantity).toBe(expected.totalQuantity);
      expect(actual.quantityUnit).toBe(expected.quantityUnit);
      expect(actual.lastShipmentDate).toBe(expected.lastShipmentDate);
      expect(actual.rawDescriptions.length).toBe(expected.rawDescriptionCount);
    }
  });

  it("collapses differently worded descriptions while preserving each one", () => {
    const brakeChamber = groups.find((group) => group.label === "Brake Chamber");
    expect(brakeChamber?.rawDescriptions).toHaveLength(3);
    for (const raw of brakeChamber?.rawDescriptions ?? []) {
      expect(SHIPMENTS.some((shipment) => shipment.productDescription === raw)).toBe(true);
    }
  });

  it("leaves an unclassifiable description under its own wording", () => {
    const unclassified = groups.find((group) => group.normalizedLabel === null);
    expect(unclassified?.label).toBe("Miscellaneous consignment as per invoice");
    expect(classifyProduct(unclassified!.label).label).toBeNull();
  });

  it("matches the domain schema", () => {
    for (const group of groups) {
      expect(() => productAggregateSchema.parse(group)).not.toThrow();
    }
  });
});

describe("supplier relationships", () => {
  const relationships = buildSupplierRelationships(SHIPMENTS, resolve);

  it("matches every hand-computed edge figure", () => {
    expect(relationships).toHaveLength(supplierListFixture.suppliers.length);

    for (const [index, expected] of supplierListFixture.suppliers.entries()) {
      const actual = relationships[index];
      expect(actual.supplier.id).toBe(expected.supplierId);
      expect(actual.shipmentCount).toBe(expected.shipmentCount);
      expect(actual.sharePct).toBe(expected.sharePct);
      expect(actual.firstShipmentDate).toBe(expected.firstShipmentDate);
      expect(actual.lastShipmentDate).toBe(expected.lastShipmentDate);
      expect(actual.totalQuantity).toBe(expected.totalQuantity);
      expect(actual.quantityUnit).toBe(expected.quantityUnit);
      expect(actual.totalDeclaredValue).toBe(expected.totalDeclaredValue);
      expect(actual.products.map((product) => product.label)).toEqual(expected.productLabels);
    }
  });

  it("refuses to total quantities across mixed units", () => {
    const beta = relationships.find((row) => row.supplier.id === "fx-supplier-beta");
    // Beta ships in both PCS and SET; a combined number would be meaningless.
    expect(beta?.totalQuantity).toBeNull();
    expect(beta?.quantityUnit).toBeNull();
  });

  it("reconciles edge counts with the record count", () => {
    const total = relationships.reduce((sum, row) => sum + row.shipmentCount, 0);
    expect(total).toBe(SHIPMENTS.length);
  });

  it("matches the domain schema", () => {
    expect(() =>
      pagedSchema(supplierRelationshipSchema).parse({
        items: relationships,
        page: 1,
        pageSize: 25,
        total: relationships.length,
        hasMore: false,
      }),
    ).not.toThrow();
  });
});

describe("import summary", () => {
  const summary = summarizeShipments("fx-buyer-acme", "import", SHIPMENTS, COVERAGE);

  it("matches every hand-computed headline figure", () => {
    expect(summary.shipmentCount).toBe(importSummaryFixture.shipmentCount);
    expect(summary.counterpartyCount).toBe(importSummaryFixture.counterpartyCount);
    expect(summary.countryCount).toBe(importSummaryFixture.countryCount);
    expect(summary.topCountry?.country.id).toBe(importSummaryFixture.topCountryId);
    expect(summary.firstShipmentDate).toBe(importSummaryFixture.firstShipmentDate);
    expect(summary.lastShipmentDate).toBe(importSummaryFixture.lastShipmentDate);
    expect(summary.currency).toBe(importSummaryFixture.currency);
  });

  it("sums only the values that were actually disclosed", () => {
    // Two records disclose no value; treating them as 0 would understate
    // nothing here, but treating them as present at all would be a fabrication.
    expect(summary.totalDeclaredValue).toBe(importSummaryFixture.totalDeclaredValue);
    const disclosed = SHIPMENTS.filter((shipment) => shipment.declaredValue !== null);
    expect(disclosed).toHaveLength(6);
  });

  it("matches the hand-computed country shares", () => {
    expect(
      summary.countryShares.map((share) => ({
        countryId: share.country.id,
        shipmentCount: share.shipmentCount,
        sharePct: share.sharePct,
      })),
    ).toEqual(importSummaryFixture.countryShares);
  });

  it("fills every month inside the observed window", () => {
    expect(summary.monthlyTrend.map((point) => point.period)).toEqual(
      importSummaryFixture.monthlyTrendPeriods,
    );
  });

  it("matches the domain schema", () => {
    expect(() => tradeSummarySchema.parse(summary)).not.toThrow();
  });
});

describe("company search row", () => {
  it("matches the hand-computed row and the domain schema", () => {
    const company = resolve("fx-buyer-acme") as TradeEntity;
    const shares = countryShares(SHIPMENTS, "origin");
    const suppliers = buildSupplierRelationships(SHIPMENTS, resolve);

    const row = {
      company,
      importShipmentCount: SHIPMENTS.length,
      exportShipmentCount: 0,
      supplierCount: suppliers.length,
      topSourceCountry: shares[0]?.country ?? null,
      lastShipmentDate: "2025-08-02",
      matchScore: 1,
    };

    const expected = companySearchFixture.results[0];
    expect(row.importShipmentCount).toBe(expected.importShipmentCount);
    expect(row.supplierCount).toBe(expected.supplierCount);
    expect(row.topSourceCountry?.id).toBe(expected.topSourceCountryId);
    expect(row.lastShipmentDate).toBe(expected.lastShipmentDate);
    expect(() => companySearchResultSchema.parse(row)).not.toThrow();
  });
});

describe("duplicate prevention", () => {
  it("drops a record whose (source, source_shipment_id) pair repeats", () => {
    const duplicated = [...SHIPMENTS, { ...SHIPMENTS[0], id: "different-local-id" }];
    const deduped = dedupeShipments(duplicated);

    expect(duplicated).toHaveLength(SHIPMENTS.length + 1);
    expect(deduped).toHaveLength(SHIPMENTS.length);
  });

  it("keeps records that share a source id across different providers", () => {
    const other = {
      ...SHIPMENTS[0],
      id: "other-provider-record",
      provenance: { ...SHIPMENTS[0].provenance, source: "other-provider" },
    };
    // Uniqueness is per provider: two providers may both call a record "1".
    expect(dedupeShipments([SHIPMENTS[0], other])).toHaveLength(2);
  });

  it("does not change counts when there is nothing to dedupe", () => {
    expect(dedupeShipments(SHIPMENTS)).toHaveLength(SHIPMENTS.length);
  });
});
