import { ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";
import { attempt } from "@/lib/attempt";
import {
  formatCount,
  formatDate,
  formatDateTime,
  formatPercent,
  formatQuantity,
  orNotAvailable,
} from "@/lib/format";
import { dateRange, first, type RawSearchParams } from "@/lib/params";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { ShipmentTable } from "@/components/trade/shipment-table";
import { TrendChart } from "@/components/trade/trend-chart";
import {
  Badge,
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

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Metadata must never throw: a provider failure here would break the route
  // before the page can render its error state.
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) return { title: "Supplier" };
  const found = await attempt(() => resolved.data.getSupplier(id));
  return { title: (found.ok && found.data?.legalName) || "Supplier" };
}

export default async function SupplierPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Supplier" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;
  const capabilities = provider.capabilities();

  const filters = {
    dateRange: dateRange(first(query.from), first(query.to)),
    productQuery: first(query.product),
  };

  const found = await attempt(() => provider.getSupplier(id));
  if (!found.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Supplier" />
        <ProviderErrorState error={found.error} />
      </div>
    );
  }
  const supplier = found.data;
  if (!supplier) notFound();

  if (!capabilities.operations.buyerInsights) {
    // Some providers expose no buyer-side records for a given market. Say so
    // rather than rendering an empty table that reads as "no buyers exist".
    const coverage = await provider.coverage();
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader eyebrow={supplier.country.name} title={supplier.legalName} />
        <EmptyState
          title="Trade data provider does not expose supplier-level records for this market."
          description="Buyer relationships for this supplier cannot be retrieved from the configured provider."
        />
        <DataSourceFooter coverage={coverage} />
      </div>
    );
  }

  const loaded = await attempt(() =>
    Promise.all([
      provider.getCompanyExportSummary(id, filters),
      provider.getSupplierBuyers(id, { ...filters, pageSize: 50 }),
      provider.getShipments({
        supplierId: id,
        ...filters,
        pageSize: 25,
        sortBy: "date",
        sortDirection: "desc",
      }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title={supplier.legalName} />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [summary, buyers, shipments, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow={supplier.country.name}
        title={supplier.legalName}
        description={
          supplier.aliases.length > 0 ? `Also recorded as: ${supplier.aliases.join(" · ")}` : undefined
        }
      />

      <Card className="mb-5">
        <dl className="grid gap-x-6 gap-y-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
          <Detail label="Country" value={supplier.country.name} />
          <Detail label="City" value={orNotAvailable(supplier.city)} />
          <Detail label="Industry" value={orNotAvailable(supplier.industry)} />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Website</dt>
            <dd className="mt-0.5">
              {supplier.website ? (
                <a
                  href={supplier.website}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                >
                  Visit <ExternalLink className="size-3" aria-hidden />
                </a>
              ) : (
                <span className="text-ink-faint">N/A</span>
              )}
            </dd>
          </div>
          <Detail label="Last synchronized" value={formatDateTime(supplier.provenance.lastSyncedAt)} />
        </dl>
      </Card>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Total shipments" value={formatCount(summary?.shipmentCount)} />
        <StatTile label="Total buyers" value={formatCount(summary?.counterpartyCount)} />
        <StatTile label="Countries served" value={formatCount(summary?.countryCount)} />
        <StatTile
          label="Last shipment"
          value={formatDate(summary?.lastShipmentDate)}
          hint={`First: ${formatDate(summary?.firstShipmentDate)}`}
        />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Shipment activity"
            description="Monthly outbound shipment counts across all buyers."
          />
          <TrendChart points={summary?.monthlyTrend ?? []} />
        </Card>
        <Card>
          <CardHeader title="Destination markets" description="Share of outbound shipment records." />
          {summary && summary.countryShares.length > 0 ? (
            <ul className="space-y-2.5">
              {summary.countryShares.map((share) => (
                <li key={share.country.id}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-ink">{share.country.name}</span>
                    <span className="numeric text-ink-muted">
                      {formatPercent(share.sharePct)} · {formatCount(share.shipmentCount)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${share.sharePct}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No destination countries recorded."
              description="The provider did not attach destination countries to these records."
            />
          )}
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader
          title="Buyers of this supplier"
          description="Every company observed receiving shipments from this supplier — the shared-supplier view."
          action={<span className="text-xs text-ink-muted">{formatCount(buyers.total)} buyers</span>}
        />
        {buyers.items.length === 0 ? (
          <EmptyState
            title="No buyer records available for this supplier."
            description="The configured provider exposes no buyer-side records for this supplier and filter combination."
            hints={["Try widening the date range"]}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Buyer</Th>
                <Th>Country</Th>
                <Th>Industry</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Share</Th>
                <Th align="right">Quantity</Th>
                <Th>Last shipment</Th>
                <Th>Products</Th>
              </tr>
            </thead>
            <tbody>
              {buyers.items.map((row) => (
                <tr key={row.buyer.id} className="hover:bg-surface-muted/60">
                  <Td>
                    <EntityLink href={`/companies/${row.buyer.id}`}>{row.buyer.legalName}</EntityLink>
                  </Td>
                  <Td>{row.buyer.country.name}</Td>
                  <Td>
                    <Value>{orNotAvailable(row.buyer.industry)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(row.shipmentCount)}
                  </Td>
                  <Td align="right" numeric>
                    {formatPercent(row.sharePct)}
                  </Td>
                  <Td align="right" numeric>
                    <Value>{formatQuantity(row.totalQuantity, row.quantityUnit)}</Value>
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    <Value>{formatDate(row.lastShipmentDate)}</Value>
                  </Td>
                  <Td className="max-w-xs">
                    <div className="flex flex-wrap gap-1">
                      {row.products.slice(0, 3).map((product) => (
                        <Badge key={product.label}>{product.label}</Badge>
                      ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="mb-5">
        <CardHeader title="Products supplied" description="Normalized from raw shipment descriptions." />
        {summary && summary.topProducts.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>HS code</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Share</Th>
                <Th align="right">Quantity</Th>
                <Th>Last shipment</Th>
              </tr>
            </thead>
            <tbody>
              {summary.topProducts.map((product) => (
                <tr key={product.label} className="hover:bg-surface-muted/60">
                  <Td className="font-medium">{product.label}</Td>
                  <Td numeric>
                    <Value>{orNotAvailable(product.hsCode)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(product.shipmentCount)}
                  </Td>
                  <Td align="right" numeric>
                    {formatPercent(product.sharePct)}
                  </Td>
                  <Td align="right" numeric>
                    <Value>{formatQuantity(product.totalQuantity, product.quantityUnit)}</Value>
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    <Value>{formatDate(product.lastShipmentDate)}</Value>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            title="No product records available."
            description="The provider returned no product descriptions for this supplier."
          />
        )}
      </Card>

      <Card>
        <CardHeader title="Recent shipments" description="Most recent outbound records." />
        <ShipmentTable shipments={shipments.items} hideSupplier />
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink">
        <Value>{value}</Value>
      </dd>
    </div>
  );
}
