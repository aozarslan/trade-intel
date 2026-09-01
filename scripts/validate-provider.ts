/**
 * Provider integration validation.
 *
 * Runs the full company-intelligence path — search, resolve, profile, import
 * summary, suppliers, shipments, product grouping — against whichever provider
 * is configured, and prints what came back.
 *
 * This is the harness for validating a real provider against a real company
 * (the first target is Kolaş Motor A.Ş.). It asserts SHAPE and INTERNAL
 * CONSISTENCY only. It deliberately does not assert supplier names, counts or
 * dates: expected results must come from the provider, never from hardcoded
 * expectations baked into the application.
 *
 *   npm run validate:provider -- "Kolaş Motor"
 *   TRADE_DATA_PROVIDER=volza npm run validate:provider -- "Kolaş Motor"
 */
import { MockTradeDataProvider } from "../src/lib/trade-data/providers/mock";
import { TradeAtlasTradeDataProvider } from "../src/lib/trade-data/providers/tradeatlas";
import { VolzaTradeDataProvider } from "../src/lib/trade-data/providers/volza";
import { CachingTradeDataProvider } from "../src/lib/trade-data/cache";
import { isProviderError } from "../src/lib/trade-data/errors";
import { compareCompanyNames } from "../src/lib/normalize/company";
import type { TradeDataProvider } from "../src/lib/trade-data/provider";

function build(): TradeDataProvider {
  const id = (process.env.TRADE_DATA_PROVIDER ?? "mock").toLowerCase();
  const inner =
    id === "volza"
      ? VolzaTradeDataProvider.fromEnv()
      : id === "tradeatlas"
        ? TradeAtlasTradeDataProvider.fromEnv()
        : new MockTradeDataProvider();
  return new CachingTradeDataProvider(inner);
}

const CHECKS: { label: string; ok: boolean; detail: string }[] = [];
function check(label: string, ok: boolean, detail = ""): void {
  CHECKS.push({ label, ok, detail });
  console.log(`${ok ? "  ✓" : "  ✗"} ${label}${detail ? ` — ${detail}` : ""}`);
}

async function main(): Promise<void> {
  const query = process.argv[2] ?? "Kolaş Motor";
  const provider = build();

  console.log(`\nProvider: ${provider.label} (${provider.id})`);
  console.log(`Query:    "${query}"\n`);

  const coverage = await provider.coverage();
  if (coverage.isDemoData) {
    console.log("!! DEMO DATA — results below are synthetic and prove nothing about real trade.\n");
  }

  console.log("1. Search company");
  const results = await provider.searchCompanies({ query, pageSize: 10 });
  check("provider returned a page", Array.isArray(results.items), `${results.items.length} rows`);
  if (results.items.length === 0) {
    console.log("\nNo companies matched. Nothing further to validate.\n");
    return summarize();
  }
  for (const row of results.items.slice(0, 5)) {
    console.log(`     · ${row.company.legalName} (${row.company.country.name})`);
  }

  console.log("\n2. Resolve company");
  const top = results.items[0];
  const match = compareCompanyNames(query, top.company.legalName);
  check(
    "top result resolves against the query",
    match.level !== "no_match",
    `score ${match.score} (${match.level})`,
  );

  console.log("\n3. Company profile");
  const company = await provider.getCompany(top.company.id);
  check("profile retrieved", company !== null, company?.legalName ?? "");
  check("provenance present", Boolean(company?.provenance.source), company?.provenance.source ?? "");

  console.log("\n4. Import summary");
  const summary = await provider.getCompanyImportSummary(top.company.id);
  check("summary retrieved", summary !== null);
  console.log(`     shipments=${summary?.shipmentCount ?? "N/A"} suppliers=${summary?.counterpartyCount ?? "N/A"} countries=${summary?.countryCount ?? "N/A"}`);
  if (summary?.topCountry) {
    console.log(`     top source: ${summary.topCountry.country.name} ${summary.topCountry.sharePct}%`);
  }

  console.log("\n5. Suppliers");
  const suppliers = await provider.getSuppliers(top.company.id, { pageSize: 50 });
  check("supplier list retrieved", Array.isArray(suppliers.items), `${suppliers.items.length} suppliers`);
  for (const row of suppliers.items.slice(0, 10)) {
    console.log(
      `     · ${row.supplier.legalName} (${row.supplier.country.name}) — ${row.shipmentCount} shipments, ${row.sharePct}%`,
    );
  }

  console.log("\n6. Shipments");
  const shipments = await provider.getShipments({ buyerId: top.company.id, pageSize: 25 });
  check("shipment list retrieved", Array.isArray(shipments.items), `${shipments.items.length} records`);

  console.log("\n7. Internal consistency");
  const supplierSum = suppliers.items.reduce((sum, row) => sum + row.shipmentCount, 0);
  check(
    "supplier shipment counts reconcile with the summary",
    summary?.shipmentCount === null || supplierSum === summary?.shipmentCount,
    `suppliers=${supplierSum} summary=${summary?.shipmentCount ?? "N/A"}`,
  );
  const shareSum = (summary?.countryShares ?? []).reduce((sum, share) => sum + share.sharePct, 0);
  check(
    "country shares sum to 100%",
    summary?.countryShares.length === 0 || Math.abs(shareSum - 100) < 0.5,
    `${shareSum.toFixed(2)}%`,
  );

  console.log("\n8. Product grouping");
  const products = summary?.topProducts ?? [];
  check("products grouped", products.length > 0, `${products.length} groups`);
  for (const product of products.slice(0, 8)) {
    console.log(`     · ${product.label} — ${product.shipmentCount} shipments (${product.rawDescriptions.length} raw variants)`);
  }

  console.log("\n9. Supplier network (shared suppliers)");
  const firstSupplier = suppliers.items[0];
  if (firstSupplier) {
    const buyers = await provider.getSupplierBuyers(firstSupplier.supplier.id, { pageSize: 25 });
    check(
      "buyer list retrieved for the top supplier",
      Array.isArray(buyers.items),
      `${buyers.items.length} buyers of ${firstSupplier.supplier.legalName}`,
    );
    for (const row of buyers.items.slice(0, 8)) {
      console.log(`     · ${row.buyer.legalName} — ${row.shipmentCount} shipments`);
    }
  }

  summarize();
}

function summarize(): void {
  const failed = CHECKS.filter((entry) => !entry.ok);
  console.log(`\n${CHECKS.length - failed.length}/${CHECKS.length} checks passed.\n`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  if (isProviderError(error)) {
    console.error(`\nProvider error [${error.code}]: ${error.message}\n`);
  } else {
    console.error("\nValidation failed:", error, "\n");
  }
  process.exitCode = 1;
});
