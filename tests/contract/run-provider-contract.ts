import { describe, expect, it } from "vitest";
import {
  OPERATION_CAPABILITY,
  supportsOperation,
  type ProviderOperation,
  type TradeDataProvider,
} from "@/lib/trade-data/provider";
import { isProviderError } from "@/lib/trade-data/errors";
import {
  buyerRelationshipSchema,
  capabilitiesSchema,
  companySearchResultSchema,
  coverageSchema,
  pagedSchema,
  productAggregateSchema,
  shipmentSchema,
  supplierRelationshipSchema,
  supplierSearchResultSchema,
  tradeEntitySchema,
  tradeSummarySchema,
} from "@/lib/trade-data/schema";

/**
 * The generic provider contract.
 *
 * Every provider — mock today, Volza and TradeAtlas once mapped — must pass
 * this identical suite. It is written to be satisfiable in two legitimate
 * ways, which is what lets an unmapped adapter pass honestly:
 *
 *   capability true  → the operation works and its output matches the schema
 *   capability false → the operation rejects with `not_supported`
 *
 * That two-way rule is the whole point. A provider cannot advertise a
 * capability it has not implemented, and cannot quietly return data for an
 * operation it has not declared. Nothing here asserts specific companies,
 * suppliers or counts: those come from the provider, never from the test.
 */
export interface ContractOptions {
  /** A company id the provider should resolve, when it supports lookup. */
  sampleCompanyId?: string;
  /** A supplier id the provider should resolve, when it supports lookup. */
  sampleSupplierId?: string;
  /** A query string expected to match at least one company, if any. */
  sampleQuery?: string;
}

/** Assert an operation fails the way an unsupported operation must fail. */
async function expectNotSupported(run: () => Promise<unknown>, operation: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    expect(isProviderError(error), `${operation} must reject with ProviderError`).toBe(true);
    if (isProviderError(error)) {
      expect(error.code, `${operation} must reject with code "not_supported"`).toBe("not_supported");
    }
    return;
  }
  throw new Error(`${operation} resolved, but the provider declares it unsupported.`);
}

export function runProviderContract(
  name: string,
  createProvider: () => TradeDataProvider,
  options: ContractOptions = {},
): void {
  describe(`provider contract: ${name}`, () => {
    const provider = createProvider();
    const capabilities = provider.capabilities();

    describe("identity and declaration", () => {
      it("exposes a stable id, label and demo flag", () => {
        expect(provider.id).toMatch(/^[a-z0-9-]+$/);
        expect(provider.label.length).toBeGreaterThan(0);
        expect(typeof provider.isDemo).toBe("boolean");
      });

      it("declares a complete capability set", () => {
        expect(() => capabilitiesSchema.parse(capabilities)).not.toThrow();
      });

      it("returns coverage without making a billed call", async () => {
        const coverage = await provider.coverage();
        expect(() => coverageSchema.parse(coverage)).not.toThrow();
        expect(coverage.source).toBe(provider.id);
        // A provider serving synthetic data must say so, so the UI can warn.
        expect(coverage.isDemoData).toBe(provider.isDemo);
      });

      it("states its limitations when it cannot serve data", async () => {
        const coverage = await provider.coverage();
        const anyOperation = Object.values(capabilities.operations).some(Boolean);
        if (!anyOperation) {
          expect(
            coverage.limitations.length,
            "a provider that supports nothing must explain why",
          ).toBeGreaterThan(0);
        }
      });
    });

    describe("capability honesty", () => {
      // Each entry runs the operation with harmless arguments. The assertion
      // is about *how* it responds relative to its declaration, not about the
      // data it returns.
      const probes: { operation: ProviderOperation; run: () => Promise<unknown> }[] = [
        { operation: "searchCompanies", run: () => provider.searchCompanies({ pageSize: 1 }) },
        { operation: "getCompany", run: () => provider.getCompany(options.sampleCompanyId ?? "unknown-id") },
        {
          operation: "getCompanyImportSummary",
          run: () => provider.getCompanyImportSummary(options.sampleCompanyId ?? "unknown-id"),
        },
        {
          operation: "getCompanyExportSummary",
          run: () => provider.getCompanyExportSummary(options.sampleCompanyId ?? "unknown-id"),
        },
        {
          operation: "getSuppliers",
          run: () => provider.getSuppliers(options.sampleCompanyId ?? "unknown-id", { pageSize: 1 }),
        },
        {
          operation: "getBuyers",
          run: () => provider.getBuyers(options.sampleCompanyId ?? "unknown-id", { pageSize: 1 }),
        },
        { operation: "searchSuppliers", run: () => provider.searchSuppliers({ pageSize: 1 }) },
        { operation: "getSupplier", run: () => provider.getSupplier(options.sampleSupplierId ?? "unknown-id") },
        {
          operation: "getSupplierBuyers",
          run: () => provider.getSupplierBuyers(options.sampleSupplierId ?? "unknown-id", { pageSize: 1 }),
        },
        { operation: "getShipments", run: () => provider.getShipments({ pageSize: 1 }) },
        { operation: "getProducts", run: () => provider.getProducts({ pageSize: 1 }) },
      ];

      for (const probe of probes) {
        const capability = OPERATION_CAPABILITY[probe.operation];
        const supported = supportsOperation(capabilities, probe.operation);

        it(`${probe.operation} behaves as declared (${capability}=${supported})`, async () => {
          if (supported) {
            await expect(probe.run()).resolves.toBeDefined();
          } else {
            await expectNotSupported(probe.run, probe.operation);
          }
        });
      }
    });

    describe("shape conformance", () => {
      it.runIf(capabilities.operations.companySearch)(
        "returns company search results matching the domain schema",
        async () => {
          const page = await provider.searchCompanies({ query: options.sampleQuery, pageSize: 5 });
          expect(() => pagedSchema(companySearchResultSchema).parse(page)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.companyLookup)(
        "returns a normalized company, or null for an unknown id",
        async () => {
          const unknown = await provider.getCompany("definitely-not-a-real-id");
          expect(unknown).toBeNull();

          if (!options.sampleCompanyId) return;
          const company = await provider.getCompany(options.sampleCompanyId);
          expect(company).not.toBeNull();
          expect(() => tradeEntitySchema.parse(company)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.importSummary && Boolean(options.sampleCompanyId))(
        "returns an import summary matching the domain schema",
        async () => {
          const summary = await provider.getCompanyImportSummary(options.sampleCompanyId as string);
          expect(() => tradeSummarySchema.parse(summary)).not.toThrow();
          expect(summary?.direction).toBe("import");
        },
      );

      it.runIf(capabilities.operations.supplierInsights && Boolean(options.sampleCompanyId))(
        "returns supplier relationships matching the domain schema",
        async () => {
          const page = await provider.getSuppliers(options.sampleCompanyId as string, { pageSize: 10 });
          expect(() => pagedSchema(supplierRelationshipSchema).parse(page)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.buyerInsights && Boolean(options.sampleSupplierId))(
        "returns buyer relationships matching the domain schema",
        async () => {
          const page = await provider.getSupplierBuyers(options.sampleSupplierId as string, { pageSize: 10 });
          expect(() => pagedSchema(buyerRelationshipSchema).parse(page)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.shipments)(
        "returns shipments matching the domain schema",
        async () => {
          const page = await provider.getShipments({ pageSize: 10 });
          expect(() => pagedSchema(shipmentSchema).parse(page)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.productSearch)(
        "returns product groups matching the domain schema",
        async () => {
          const page = await provider.getProducts({ pageSize: 10 });
          expect(() => pagedSchema(productAggregateSchema).parse(page)).not.toThrow();
        },
      );

      it.runIf(capabilities.operations.supplierInsights)(
        "returns supplier search results matching the domain schema",
        async () => {
          const page = await provider.searchSuppliers({ pageSize: 5 });
          expect(() => pagedSchema(supplierSearchResultSchema).parse(page)).not.toThrow();
        },
      );
    });

    describe("provenance", () => {
      it.runIf(capabilities.operations.shipments)(
        "stamps every shipment with source, source id and sync time",
        async () => {
          const page = await provider.getShipments({ pageSize: 50 });
          for (const shipment of page.items) {
            expect(shipment.provenance.source).toBe(provider.id);
            expect(shipment.provenance.sourceId, "source id must be preserved").toBeTruthy();
          }
        },
      );

      it.runIf(capabilities.operations.shipments)(
        "keeps source shipment ids unique within the provider",
        async () => {
          const page = await provider.getShipments({ pageSize: 200 });
          const ids = page.items.map((shipment) => shipment.provenance.sourceId);
          expect(new Set(ids).size, "duplicate source_shipment_id would double-count").toBe(ids.length);
        },
      );

      it.runIf(capabilities.operations.companyLookup && Boolean(options.sampleCompanyId))(
        "stamps company records with provenance",
        async () => {
          const company = await provider.getCompany(options.sampleCompanyId as string);
          expect(company?.provenance.source).toBe(provider.id);
        },
      );
    });

    describe("null discipline", () => {
      it.runIf(capabilities.operations.shipments)(
        "never substitutes zero for an undisclosed quantity or value",
        async () => {
          const page = await provider.getShipments({ pageSize: 200 });
          for (const shipment of page.items) {
            // A unit without a quantity, or a currency without a value, means
            // a placeholder leaked into a field that should have been null.
            if (shipment.quantity === null) expect(shipment.quantityUnit).toBeNull();
            if (shipment.declaredValue === null) expect(shipment.currency).toBeNull();
          }
        },
      );

      it.runIf(!capabilities.fields.declaredValues && capabilities.operations.shipments)(
        "reports no declared values when it declares that field unavailable",
        async () => {
          const page = await provider.getShipments({ pageSize: 100 });
          for (const shipment of page.items) {
            expect(shipment.declaredValue).toBeNull();
          }
        },
      );

      it.runIf(!capabilities.fields.taxIdentifiers && capabilities.operations.companyLookup && Boolean(options.sampleCompanyId))(
        "reports no tax identifier when it declares that field unavailable",
        async () => {
          const company = await provider.getCompany(options.sampleCompanyId as string);
          expect(company?.taxIdentifier).toBeNull();
        },
      );
    });

    describe("pagination", () => {
      it.runIf(capabilities.operations.shipments)("clamps and reports paging consistently", async () => {
        const page = await provider.getShipments({ page: 1, pageSize: 5 });
        expect(page.page).toBe(1);
        expect(page.pageSize).toBeLessThanOrEqual(200);
        expect(page.items.length).toBeLessThanOrEqual(page.pageSize);
        if (page.total !== null) {
          expect(page.hasMore).toBe(page.items.length < page.total);
        }
      });

      it.runIf(capabilities.operations.shipments)("does not repeat records across pages", async () => {
        const first = await provider.getShipments({ page: 1, pageSize: 5, sortBy: "date" });
        if (!first.hasMore) return;
        const second = await provider.getShipments({ page: 2, pageSize: 5, sortBy: "date" });
        const overlap = new Set(first.items.map((s) => s.id));
        for (const shipment of second.items) {
          expect(overlap.has(shipment.id), "page 2 repeated a record from page 1").toBe(false);
        }
      });
    });

    describe("filtering", () => {
      it.runIf(capabilities.operations.countryFilters && capabilities.operations.shipments)(
        "honours an origin country filter",
        async () => {
          const unfiltered = await provider.getShipments({ pageSize: 200 });
          const origin = unfiltered.items.find((s) => s.originCountry)?.originCountry;
          if (!origin) return;

          const filtered = await provider.getShipments({ originCountryIds: [origin.id], pageSize: 200 });
          for (const shipment of filtered.items) {
            expect(shipment.originCountry?.id).toBe(origin.id);
          }
        },
      );

      it.runIf(capabilities.operations.hsCodeSearch && capabilities.operations.shipments)(
        "honours an HS code prefix filter",
        async () => {
          const unfiltered = await provider.getShipments({ pageSize: 200 });
          const hsCode = unfiltered.items.find((s) => s.hsCode)?.hsCode;
          if (!hsCode) return;

          const prefix = hsCode.replace(/\./g, "").slice(0, 4);
          const filtered = await provider.getShipments({ hsCodes: [prefix], pageSize: 200 });
          expect(filtered.items.length).toBeGreaterThan(0);
          for (const shipment of filtered.items) {
            expect(shipment.hsCode?.replace(/\./g, "")).toMatch(new RegExp(`^${prefix}`));
          }
        },
      );

      it.runIf(capabilities.operations.shipments)(
        "returns an empty page, not an error, for a filter that matches nothing",
        async () => {
          const filtered = await provider.getShipments({
            dateRange: { from: "1900-01-01", to: "1900-12-31" },
            pageSize: 10,
          });
          expect(filtered.items).toHaveLength(0);
          expect(filtered.hasMore).toBe(false);
        },
      );
    });

    describe("internal consistency", () => {
      it.runIf(
        capabilities.operations.importSummary &&
          capabilities.operations.supplierInsights &&
          Boolean(options.sampleCompanyId),
      )("reconciles supplier counts with the import summary", async () => {
        const companyId = options.sampleCompanyId as string;
        const summary = await provider.getCompanyImportSummary(companyId);
        const suppliers = await provider.getSuppliers(companyId, { pageSize: 200 });

        if (summary?.shipmentCount === null || summary === null) return;
        const supplierTotal = suppliers.items.reduce((sum, row) => sum + row.shipmentCount, 0);
        expect(supplierTotal).toBe(summary.shipmentCount);
      });

      it.runIf(capabilities.operations.importSummary && Boolean(options.sampleCompanyId))(
        "produces country shares that sum to 100%",
        async () => {
          const summary = await provider.getCompanyImportSummary(options.sampleCompanyId as string);
          if (!summary || summary.countryShares.length === 0) return;
          const total = summary.countryShares.reduce((sum, share) => sum + share.sharePct, 0);
          expect(Math.abs(total - 100)).toBeLessThan(0.5);
        },
      );

      it.runIf(capabilities.operations.productSearch)(
        "keeps every raw description attached to its product group",
        async () => {
          const page = await provider.getProducts({ pageSize: 50 });
          for (const product of page.items) {
            // Grouping must never discard the source wording.
            expect(product.rawDescriptions.length).toBeGreaterThan(0);
          }
        },
      );
    });
  });
}
