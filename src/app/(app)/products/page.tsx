import { formatCount, formatDate, formatPercent, formatQuantity, orNotAvailable } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { dateRange, first, flatten, list, pageNumber, type RawSearchParams } from "@/lib/params";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { COUNTRY_OPTIONS } from "@/lib/filter-options";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { Field, FilterBar, SelectField, TextField } from "@/components/trade/filter-bar";
import { Pagination } from "@/components/trade/pagination";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Products" };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Products" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  const loaded = await attempt(() =>
    Promise.all([
      provider.getProducts({
        query: first(params.q),
        hsCodes: list(params.hs),
        supplierCountryIds: list(params.origin),
        buyerCountryIds: list(params.destination),
        dateRange: dateRange(first(params.from), first(params.to)),
        page: pageNumber(params.page),
        pageSize: 40,
      }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Products" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [results, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Product intelligence"
        title="Products"
        description="Raw customs descriptions grouped into normalized products. Grouping never replaces the source wording — every raw description folded into a group is listed."
      />

      <FilterBar action="/products">
        <Field label="Product keyword">
          <TextField name="q" defaultValue={first(params.q)} placeholder="e.g. brake" width="w-52" />
        </Field>
        <Field label="HS code">
          <TextField name="hs" defaultValue={first(params.hs)} placeholder="8708" width="w-24" />
        </Field>
        <Field label="Origin">
          <SelectField name="origin" defaultValue={first(params.origin)} options={COUNTRY_OPTIONS} />
        </Field>
        <Field label="Destination">
          <SelectField
            name="destination"
            defaultValue={first(params.destination)}
            options={COUNTRY_OPTIONS}
          />
        </Field>
      </FilterBar>

      <Card>
        {results.items.length === 0 ? (
          <EmptyState
            title="No products match these filters."
            description="The provider returned no product records for this combination."
            hints={["Try a shorter keyword", "Clear the HS code filter"]}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Normalized product</Th>
                  <Th>HS code</Th>
                  <Th>Category</Th>
                  <Th align="right">Shipments</Th>
                  <Th align="right">Share</Th>
                  <Th align="right">Quantity</Th>
                  <Th>Last shipment</Th>
                  <Th>Raw descriptions folded in</Th>
                </tr>
              </thead>
              <tbody>
                {results.items.map((product) => (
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
                    <Td numeric className="whitespace-nowrap">
                      <Value>{formatDate(product.lastShipmentDate)}</Value>
                    </Td>
                    <Td className="max-w-md text-[11px] text-ink-faint">
                      {product.rawDescriptions.join(" · ")}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={results}
              basePath="/products"
              searchParams={flatten(params)}
              label="product groups"
            />
          </>
        )}
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
