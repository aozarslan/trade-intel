import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { formatCompact, formatCount, formatDate, formatPercent } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { GlobalSearchForm } from "@/components/trade/search-form";
import {
  Card,
  CardHeader,
  EmptyState,
  EntityLink,
  PageHeader,
  StatTile,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Trade intelligence" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  // One page each; the caching layer collapses repeats across components.
  const loaded = await attempt(() =>
    Promise.all([
      provider.searchCompanies({ pageSize: 200 }),
      provider.searchSuppliers({ pageSize: 200 }),
      provider.getShipments({ pageSize: 8, sortBy: "date", sortDirection: "desc" }),
      provider.getProducts({ pageSize: 6 }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Trade intelligence" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [companies, suppliers, shipments, products, coverage] = loaded.data;

  const countryIds = new Set<string>();
  for (const row of companies.items) {
    if (row.topSourceCountry) countryIds.add(row.topSourceCountry.id);
    countryIds.add(row.company.country.id);
  }
  for (const row of suppliers.items) countryIds.add(row.supplier.country.id);

  const topSuppliers = [...suppliers.items]
    .sort((a, b) => (b.shipmentCount ?? 0) - (a.shipmentCount ?? 0))
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Trade intelligence"
        description="Search an importer to see what it buys, from whom, and how often. Every figure is computed from the configured provider's records."
      />

      <div className="mb-5 max-w-2xl">
        <GlobalSearchForm placeholder="Search company, supplier, product…" />
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Companies in coverage"
          value={formatCount(companies.total)}
          hint="Importers with at least one record"
        />
        <StatTile
          label="Suppliers"
          value={formatCount(suppliers.total)}
          hint="Distinct exporting entities"
        />
        <StatTile
          label="Shipment records"
          value={formatCompact(shipments.total)}
          hint={coverage.dateRange ? `${coverage.dateRange.from} → ${coverage.dateRange.to}` : undefined}
        />
        <StatTile
          label="Countries"
          value={formatCount(countryIds.size)}
          hint="Observed origins and destinations"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent shipments"
            description="Most recent dated records across all companies in coverage."
            action={
              <Link
                href="/shipments"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                All shipments <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          {shipments.items.length === 0 ? (
            <EmptyState
              title="No shipment records available."
              description="The configured provider returned no shipment-level records."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Buyer</Th>
                  <Th>Supplier</Th>
                  <Th>Product</Th>
                </tr>
              </thead>
              <tbody>
                {shipments.items.map((shipment) => (
                  <tr key={shipment.id} className="hover:bg-surface-muted/60">
                    <Td numeric className="whitespace-nowrap">
                      <Value>{formatDate(shipment.shipmentDate)}</Value>
                    </Td>
                    <Td>
                      <EntityLink href={`/companies/${shipment.buyer.id}`}>
                        {shipment.buyer.legalName}
                      </EntityLink>
                    </Td>
                    <Td>
                      <EntityLink href={`/suppliers/${shipment.supplier.id}`}>
                        {shipment.supplier.legalName}
                      </EntityLink>
                    </Td>
                    <Td className="max-w-[16rem]">
                      <span className="block truncate" title={shipment.productDescription}>
                        {shipment.normalizedProduct ?? shipment.productDescription}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Top suppliers"
            description="Ranked by shipment count across all buyers."
            action={
              <Link href="/suppliers" className="text-xs font-medium text-accent hover:underline">
                All
              </Link>
            }
          />
          <ul className="space-y-2.5">
            {topSuppliers.map((row) => (
              <li key={row.supplier.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <EntityLink href={`/suppliers/${row.supplier.id}`} className="block truncate text-xs">
                    {row.supplier.legalName}
                  </EntityLink>
                  <p className="truncate text-[11px] text-ink-faint">
                    {row.supplier.country.name} · {formatCount(row.buyerCount)} buyers
                  </p>
                </div>
                <span className="numeric shrink-0 text-xs font-semibold text-ink">
                  {formatCount(row.shipmentCount)}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Top products" description="Normalized across raw customs descriptions." />
          <ul className="space-y-2.5">
            {products.items.map((product) => (
              <li key={product.label} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-ink">{product.label}</p>
                  <p className="truncate text-[11px] text-ink-faint">
                    {product.hsCode ?? "No HS code"} · {formatPercent(product.sharePct)} of records
                  </p>
                </div>
                <span className="numeric shrink-0 text-xs font-semibold text-ink">
                  {formatCount(product.shipmentCount)}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Saved companies"
            description="Watchlists, notes and alerts are organization-scoped."
          />
          <EmptyState
            title="No saved companies yet."
            description="Saving companies requires a signed-in organization. Configure Supabase to enable watchlists, notes, tags and alerts."
            hints={[
              "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY",
              "Apply supabase/migrations/0001_init.sql",
            ]}
          />
        </Card>
      </div>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
