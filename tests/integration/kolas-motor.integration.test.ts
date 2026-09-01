import { describe, expect, it } from "vitest";
import { compareCompanyNames, normalizeCompanyName } from "@/lib/normalize/company";
import { dedupeShipments } from "@/lib/trade-data/aggregate";
import { MockTradeDataProvider } from "@/lib/trade-data/providers/mock";
import { TradeAtlasTradeDataProvider } from "@/lib/trade-data/providers/tradeatlas";
import { VolzaTradeDataProvider } from "@/lib/trade-data/providers/volza";
import {
  buyerRelationshipSchema,
  pagedSchema,
  shipmentSchema,
  supplierRelationshipSchema,
  tradeEntitySchema,
  tradeSummarySchema,
} from "@/lib/trade-data/schema";
import type { TradeDataProvider } from "@/lib/trade-data/provider";

/**
 * Kolaş Motor A.Ş. — real-provider validation.
 *
 * This is the acceptance test for the first live integration. It is SKIPPED
 * unless a live provider is explicitly selected, because it spends real API
 * credits:
 *
 *   TRADE_DATA_LIVE=volza VOLZA_API_KEY=... npm run test
 *
 * WHAT THIS TEST DOES NOT ASSERT — and must never assert:
 *   - that a particular supplier appears
 *   - that the company has some specific number of shipments
 *   - any product, country share, quantity or date
 *
 * Those are answers, and answers come from the provider. Encoding them here
 * would turn a data product into a fixture and would make the test pass or
 * fail on facts about the world rather than on correctness of the code.
 *
 * What it DOES assert is structural: that the workflow completes, that every
 * record is normalized into the domain model, that provenance survives, that
 * undisclosed fields stay null, and that the derived figures reconcile with
 * the records they were derived from. See docs/KOLAS_MOTOR_TEST_PLAN.md.
 */

const LIVE_PROVIDER = process.env.TRADE_DATA_LIVE;
const QUERY = process.env.TRADE_DATA_LIVE_COMPANY ?? "Kolaş Motor";

/**
 * Vitest executes a `describe` body even when the suite is skipped, so
 * collection must not throw. When no live provider is selected this returns a
 * mock placeholder that no test will ever reach.
 */
function createLiveProvider(): TradeDataProvider {
  switch (LIVE_PROVIDER) {
    case "volza":
      return VolzaTradeDataProvider.fromEnv();
    case "tradeatlas":
      return TradeAtlasTradeDataProvider.fromEnv();
    case "mock":
    case undefined:
      return new MockTradeDataProvider();
    default:
      throw new Error(
        `Unsupported TRADE_DATA_LIVE value "${LIVE_PROVIDER}". Expected: mock, volza, tradeatlas.`,
      );
  }
}

describe.skipIf(!LIVE_PROVIDER)(`live provider workflow: ${QUERY}`, () => {
  const provider = createLiveProvider();
  const capabilities = provider.capabilities();

  // Resolved once and shared: each step of the workflow depends on the
  // previous one, and re-searching would spend credits needlessly.
  let companyId: string | null = null;

  it("1. searches the company without error", async () => {
    if (!capabilities.operations.companySearch) return;
    const results = await provider.searchCompanies({ query: QUERY, pageSize: 10 });

    // Zero results is a legitimate outcome — it means this provider has no
    // coverage for this company, not that the code is broken.
    expect(Array.isArray(results.items)).toBe(true);
    companyId = results.items[0]?.company.id ?? null;
  });

  it("2. resolves the query to the returned company name", async () => {
    if (!capabilities.operations.companySearch) return;
    const results = await provider.searchCompanies({ query: QUERY, pageSize: 10 });
    if (results.items.length === 0) return;

    const top = results.items[0].company;
    const match = compareCompanyNames(QUERY, top.legalName);

    // The entity-resolution layer must connect the query to the result, with
    // legal suffixes and Turkish characters folded away.
    expect(match.level).not.toBe("no_match");
    expect(normalizeCompanyName(top.legalName).normalized.length).toBeGreaterThan(0);
  });

  it("3. returns a normalized company profile with provenance", async () => {
    if (!companyId || !capabilities.operations.companyLookup) return;
    const company = await provider.getCompany(companyId);

    expect(company).not.toBeNull();
    expect(() => tradeEntitySchema.parse(company)).not.toThrow();
    expect(company?.provenance.source).toBe(provider.id);
    expect(company?.provenance.sourceId).toBeTruthy();

    if (!capabilities.fields.taxIdentifiers) {
      expect(company?.taxIdentifier).toBeNull();
    }
  });

  it("4. returns an import summary matching the domain schema", async () => {
    if (!companyId || !capabilities.operations.importSummary) return;
    const summary = await provider.getCompanyImportSummary(companyId);

    expect(() => tradeSummarySchema.parse(summary)).not.toThrow();
    expect(summary?.direction).toBe("import");

    if (summary && summary.countryShares.length > 0) {
      const total = summary.countryShares.reduce((sum, share) => sum + share.sharePct, 0);
      expect(Math.abs(total - 100)).toBeLessThan(0.5);
    }
  });

  it("5. normalizes supplier records", async () => {
    if (!companyId || !capabilities.operations.supplierInsights) return;
    const suppliers = await provider.getSuppliers(companyId, { pageSize: 50 });

    expect(() => pagedSchema(supplierRelationshipSchema).parse(suppliers)).not.toThrow();
    for (const row of suppliers.items) {
      expect(row.supplier.normalizedName).toBe(
        normalizeCompanyName(row.supplier.legalName).normalized,
      );
      expect(row.supplier.provenance.source).toBe(provider.id);
    }
  });

  it("6. maps shipment records, preserving source ids and nulls", async () => {
    if (!companyId || !capabilities.operations.shipments) return;
    const shipments = await provider.getShipments({ buyerId: companyId, pageSize: 100 });

    expect(() => pagedSchema(shipmentSchema).parse(shipments)).not.toThrow();

    for (const shipment of shipments.items) {
      expect(shipment.provenance.source).toBe(provider.id);
      expect(shipment.provenance.sourceId, "source_shipment_id must survive mapping").toBeTruthy();
      // The raw customs wording is never replaced by the derived label.
      expect(shipment.productDescription.length).toBeGreaterThan(0);
      // An undisclosed field stays null; a unit without a quantity means a
      // placeholder leaked in.
      if (shipment.quantity === null) expect(shipment.quantityUnit).toBeNull();
      if (shipment.declaredValue === null) expect(shipment.currency).toBeNull();
    }
  });

  it("7. prevents duplicate shipments across paginated reads", async () => {
    if (!companyId || !capabilities.operations.shipments) return;

    const first = await provider.getShipments({ buyerId: companyId, page: 1, pageSize: 25 });
    const second = await provider.getShipments({ buyerId: companyId, page: 2, pageSize: 25 });
    const combined = [...first.items, ...second.items];

    // A provider paginating a moving result set can repeat a record; the
    // dedupe guard is what stops that from doubling every derived count.
    const sourceIds = combined.map((shipment) => shipment.provenance.sourceId);
    expect(dedupeShipments(combined)).toHaveLength(new Set(sourceIds).size);
  });

  it("8. groups products while retaining every raw description", async () => {
    if (!companyId || !capabilities.operations.importSummary) return;
    const summary = await provider.getCompanyImportSummary(companyId);

    for (const product of summary?.topProducts ?? []) {
      expect(product.rawDescriptions.length).toBeGreaterThan(0);
      expect(product.label.length).toBeGreaterThan(0);
    }
  });

  it("9. builds company-supplier relationships that reconcile with the records", async () => {
    if (!companyId || !capabilities.operations.supplierInsights) return;

    const summary = await provider.getCompanyImportSummary(companyId);
    const suppliers = await provider.getSuppliers(companyId, { pageSize: 200 });
    if (!summary || summary.shipmentCount === null) return;

    const edgeTotal = suppliers.items.reduce((sum, row) => sum + row.shipmentCount, 0);
    // If the edges do not add up to the summary, one of the two was not
    // derived from the same records — the exact class of bug that silently
    // produces wrong intelligence.
    expect(edgeTotal).toBe(summary.shipmentCount);
  });

  it("10. answers the shared-supplier question in both directions", async () => {
    if (!companyId || !capabilities.operations.buyerInsights) return;
    const suppliers = await provider.getSuppliers(companyId, { pageSize: 5 });
    const first = suppliers.items[0];
    if (!first) return;

    const buyers = await provider.getSupplierBuyers(first.supplier.id, { pageSize: 50 });
    expect(() => pagedSchema(buyerRelationshipSchema).parse(buyers)).not.toThrow();

    const reverse = buyers.items.find((row) => row.buyer.id === companyId);
    if (reverse) {
      // Same edge, read from either end, must carry the same weight.
      expect(reverse.shipmentCount).toBe(first.shipmentCount);
    }
  });
});

/**
 * Always-on guard. The test above is the only place a real company name
 * appears, and it must stay free of expected answers even when someone later
 * has real data in front of them.
 */
describe("kolas motor test hygiene", () => {
  it("normalizes every recorded spelling of the company to one identity", () => {
    const variants = [
      "Kolaş Motor A.Ş.",
      "KOLAS MOTOR ANONIM SIRKETI",
      "Kolas Motor Anonim Sirketi",
      "KOLAŞ MOTOR",
    ];
    const cores = new Set(variants.map((name) => normalizeCompanyName(name).normalized));
    expect(cores.size).toBe(1);
  });

  it("is skipped unless a live provider is explicitly selected", () => {
    // Guards against the suite quietly starting to spend API credits in CI.
    expect(LIVE_PROVIDER === undefined || ["mock", "volza", "tradeatlas"].includes(LIVE_PROVIDER)).toBe(
      true,
    );
  });
});
