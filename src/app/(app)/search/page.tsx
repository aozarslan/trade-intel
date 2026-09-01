import { formatCount, formatDate, formatPercent, orNotAvailable } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { first, type RawSearchParams } from "@/lib/params";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { GlobalSearchForm } from "@/components/trade/search-form";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  EntityLink,
  PageHeader,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Search" };

/**
 * Global search fans out to companies, suppliers and products in one render.
 * Name matching is fuzzy and Turkish-aware (see lib/normalize/company.ts), so
 * "Kolas", "Kolaş" and "KOLAS A.S." reach the same entity.
 */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const query = first(params.q)?.trim() ?? "";
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Search" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  if (!query) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Search"
          description="Find an importer, a foreign supplier or a product across the configured provider's records."
        />
        <GlobalSearchForm autoFocus />
        <div className="mt-4">
          <EmptyState
            title="Enter a search term."
            description="Company and supplier names are matched with Turkish-aware normalization, so legal suffixes and diacritics do not have to match exactly."
            hints={['Company: "otomotiv"', 'Supplier: "ningbo"', 'Product: "brake chamber"']}
          />
        </div>
      </div>
    );
  }

  const loaded = await attempt(() =>
    Promise.all([
      provider.searchCompanies({ query, pageSize: 10 }),
      provider.searchSuppliers({ query, pageSize: 10 }),
      provider.getProducts({ query, pageSize: 8 }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Search" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [companies, suppliers, products, coverage] = loaded.data;


  const nothingFound =
    companies.items.length === 0 && suppliers.items.length === 0 && products.items.length === 0;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader eyebrow="Search results" title={`“${query}”`} />
      <div className="mb-5 max-w-2xl">
        <GlobalSearchForm defaultValue={query} />
      </div>

      {nothingFound ? (
        <EmptyState
          title="No matches found."
          description="The provider has no company, supplier or product record matching this term."
          hints={[
            "Try a shorter fragment of the name",
            "Legal suffixes (A.Ş., Ltd. Şti., Co. Ltd.) are ignored when matching",
          ]}
        />
      ) : null}

      {companies.items.length > 0 ? (
        <Card className="mb-4">
          <CardHeader
            title="Companies"
            description="Importers matching the query."
            action={
              <a href={`/companies?q=${encodeURIComponent(query)}`} className="text-xs font-medium text-accent hover:underline">
                Refine
              </a>
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>Company</Th>
                <Th>Country</Th>
                <Th>Industry</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Suppliers</Th>
                <Th>Last shipment</Th>
                <Th align="right">Match</Th>
              </tr>
            </thead>
            <tbody>
              {companies.items.map((row) => (
                <tr key={row.company.id} className="hover:bg-surface-muted/60">
                  <Td>
                    <EntityLink href={`/companies/${row.company.id}`}>
                      {row.company.legalName}
                    </EntityLink>
                  </Td>
                  <Td>{row.company.country.name}</Td>
                  <Td>
                    <Value>{orNotAvailable(row.company.industry)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    <Value>{formatCount(row.importShipmentCount)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    <Value>{formatCount(row.supplierCount)}</Value>
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    <Value>{formatDate(row.lastShipmentDate)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    {formatPercent(row.matchScore * 100, 0)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      {suppliers.items.length > 0 ? (
        <Card className="mb-4">
          <CardHeader
            title="Suppliers"
            description="Exporting entities matching the query."
            action={
              <a href={`/suppliers?q=${encodeURIComponent(query)}`} className="text-xs font-medium text-accent hover:underline">
                Refine
              </a>
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>Supplier</Th>
                <Th>Country</Th>
                <Th align="right">Shipments</Th>
                <Th align="right">Buyers</Th>
                <Th>Top products</Th>
                <Th align="right">Match</Th>
              </tr>
            </thead>
            <tbody>
              {suppliers.items.map((row) => (
                <tr key={row.supplier.id} className="hover:bg-surface-muted/60">
                  <Td>
                    <EntityLink href={`/suppliers/${row.supplier.id}`}>
                      {row.supplier.legalName}
                    </EntityLink>
                  </Td>
                  <Td>{row.supplier.country.name}</Td>
                  <Td align="right" numeric>
                    <Value>{formatCount(row.shipmentCount)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    <Value>{formatCount(row.buyerCount)}</Value>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {row.topProducts.map((product) => (
                        <Badge key={product}>{product}</Badge>
                      ))}
                    </div>
                  </Td>
                  <Td align="right" numeric>
                    {formatPercent(row.matchScore * 100, 0)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      {products.items.length > 0 ? (
        <Card className="mb-4">
          <CardHeader title="Products" description="Normalized product groups matching the query." />
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>HS code</Th>
                <Th>Category</Th>
                <Th align="right">Shipments</Th>
                <Th>Last shipment</Th>
              </tr>
            </thead>
            <tbody>
              {products.items.map((product) => (
                <tr key={product.label} className="hover:bg-surface-muted/60">
                  <Td className="font-medium">{product.label}</Td>
                  <Td numeric>
                    <Value>{orNotAvailable(product.hsCode)}</Value>
                  </Td>
                  <Td>
                    <Value>{orNotAvailable(product.category)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(product.shipmentCount)}
                  </Td>
                  <Td numeric className="whitespace-nowrap">
                    <Value>{formatDate(product.lastShipmentDate)}</Value>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
