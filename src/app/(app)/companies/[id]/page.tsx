import { ExternalLink, Globe, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { attempt } from "@/lib/attempt";
import {
  formatCount,
  formatDate,
  formatDateTime,
  formatMoney,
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
  if (!resolved.ok) return { title: "Company" };
  const found = await attempt(() => resolved.data.getCompany(id));
  return { title: (found.ok && found.data?.legalName) || "Company" };
}

export default async function CompanyPage({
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
        <PageHeader title="Company" />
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

  const found = await attempt(() => provider.getCompany(id));
  if (!found.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Company" />
        <ProviderErrorState error={found.error} />
      </div>
    );
  }
  const company = found.data;
  if (!company) notFound();

  const loaded = await attempt(() =>
    Promise.all([
      provider.getCompanyImportSummary(id, filters),
      provider.getSuppliers(id, { ...filters, pageSize: 50 }),
      provider.getShipments({
        buyerId: id,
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
        <PageHeader title={company.legalName} />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [summary, suppliers, shipments, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow={company.country.name}
        title={company.legalName}
        description={
          company.aliases.length > 0
            ? `Also recorded as: ${company.aliases.join(" · ")}`
            : undefined
        }
      />

      <Card className="mb-5">
        <dl className="grid gap-x-6 gap-y-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <Detail label="Country" value={company.country.name} icon={<Globe className="size-3" />} />
          <Detail label="City" value={orNotAvailable(company.city)} icon={<MapPin className="size-3" />} />
          <Detail label="Industry" value={orNotAvailable(company.industry)} />
          <Detail
            label="Tax identifier"
            value={
              capabilities.fields.taxIdentifiers
                  ? orNotAvailable(company.taxIdentifier)
                  : "Not exposed by provider"
            }
          />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Website</dt>
            <dd className="mt-0.5">
              {company.website ? (
                <a
                  href={company.website}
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
          <Detail label="Last synchronized" value={formatDateTime(company.provenance.lastSyncedAt)} />
        </dl>
      </Card>

      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
        Import intelligence
      </h2>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Import shipments" value={formatCount(summary?.shipmentCount)} />
        <StatTile label="Suppliers" value={formatCount(summary?.counterpartyCount)} />
        <StatTile label="Source countries" value={formatCount(summary?.countryCount)} />
        <StatTile
          label={summary?.topCountry ? summary.topCountry.country.name : "Top source"}
          value={formatPercent(summary?.topCountry?.sharePct)}
          hint={
            summary?.topCountry
              ? `${formatCount(summary.topCountry.shipmentCount)} of ${formatCount(summary.shipmentCount)} shipments`
              : "No origin country recorded"
          }
          tone="accent"
        />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Import activity"
            description="Monthly shipment counts across the observed record window."
          />
          <TrendChart points={summary?.monthlyTrend ?? []} />
        </Card>

        <Card>
          <CardHeader title="Source countries" description="Share of import shipment records." />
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
              title="No origin countries recorded."
              description="The provider did not attach an origin country to this company's records."
            />
          )}
          <dl className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs">
            <Row label="First shipment" value={formatDate(summary?.firstShipmentDate)} />
            <Row label="Last shipment" value={formatDate(summary?.lastShipmentDate)} />
            <Row
              label="Declared value"
              value={
                capabilities.fields.declaredValues
                  ? formatMoney(summary?.totalDeclaredValue, summary?.currency)
                  : "Not exposed by provider"
              }
            />
          </dl>
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader
          title="Supplier network"
          description="Suppliers that shipped to this company, ranked by shipment count."
          action={
            <span className="text-xs text-ink-muted">
              {formatCount(suppliers.total)} suppliers
            </span>
          }
        />
        {suppliers.items.length === 0 ? (
          <EmptyState
            title="No supplier data available for this company."
            description="The configured provider exposes no supplier-level records for this company and filter combination."
            hints={["Try widening the date range", "Remove the product filter"]}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Supplier</Th>
                <Th>Country</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Share</Th>
                <Th align="right">Quantity</Th>
                <Th>Last shipment</Th>
                <Th>Products supplied</Th>
              </tr>
            </thead>
            <tbody>
              {suppliers.items.map((row) => (
                <tr key={row.supplier.id} className="hover:bg-surface-muted/60">
                  <Td>
                    <EntityLink href={`/suppliers/${row.supplier.id}`}>
                      {row.supplier.legalName}
                    </EntityLink>
                    {row.supplier.city ? (
                      <span className="block text-[11px] text-ink-faint">{row.supplier.city}</span>
                    ) : null}
                  </Td>
                  <Td>{row.supplier.country.name}</Td>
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
                  <Td className="max-w-sm">
                    <div className="flex flex-wrap gap-1">
                      {row.products.slice(0, 4).map((product) => (
                        <Badge key={product.label}>{product.label}</Badge>
                      ))}
                      {row.products.length > 4 ? (
                        <Badge tone="neutral">+{row.products.length - 4}</Badge>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="mb-5">
        <CardHeader
          title="Product intelligence"
          description="Raw customs descriptions grouped into normalized products. The original wording is preserved on every record."
        />
        {summary && summary.topProducts.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <Th>Normalized product</Th>
                <Th>HS code</Th>
                <Th>Category</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Share</Th>
                <Th align="right">Quantity</Th>
                <Th>Raw descriptions</Th>
              </tr>
            </thead>
            <tbody>
              {summary.topProducts.map((product) => (
                <tr key={product.label} className="hover:bg-surface-muted/60">
                  <Td className="font-medium">
                    {product.label}
                    {product.normalizedLabel === null ? (
                      <Badge tone="warning" className="ml-1.5">
                        unclassified
                      </Badge>
                    ) : null}
                  </Td>
                  <Td numeric>
                    <Value>{orNotAvailable(product.hsCode)}</Value>
                  </Td>
                  <Td>
                    <Value>{orNotAvailable(product.category)}</Value>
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
                  <Td className="max-w-md text-[11px] text-ink-faint">
                    {product.rawDescriptions.slice(0, 3).join(" · ")}
                    {product.rawDescriptions.length > 3
                      ? ` · +${product.rawDescriptions.length - 3} more`
                      : ""}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            title="No product records available."
            description="The provider returned no product descriptions for this company."
          />
        )}
      </Card>

      <Card>
        <CardHeader
          title="Shipment history"
          description="Most recent import records. Fields the provider does not expose show as N/A."
          action={
            <a
              href={`/shipments?buyer=${company.id}`}
              className="text-xs font-medium text-accent hover:underline"
            >
              Open in shipment explorer
            </a>
          }
        />
        <ShipmentTable shipments={shipments.items} hideBuyer />
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}

function Detail({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1 font-medium text-ink">
        {icon}
        <Value>{value}</Value>
      </dd>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="numeric font-medium">
        <Value>{value}</Value>
      </dd>
    </div>
  );
}
