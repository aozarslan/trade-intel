import { formatCount, formatDate, orNotAvailable } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { dateRange, first, flatten, list, pageNumber, type RawSearchParams } from "@/lib/params";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { COUNTRY_OPTIONS, SORT_OPTIONS } from "@/lib/filter-options";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { Field, FilterBar, SelectField, TextField } from "@/components/trade/filter-bar";
import { Pagination } from "@/components/trade/pagination";
import {
  Badge,
  Card,
  EmptyState,
  EntityLink,
  PageHeader,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Suppliers" };

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Suppliers" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  const loaded = await attempt(() =>
    Promise.all([
      provider.searchSuppliers({
        query: first(params.q),
        countryIds: list(params.country),
        buyerCountryIds: list(params.buyerCountry),
        hsCodes: list(params.hs),
        productQuery: first(params.product),
        dateRange: dateRange(first(params.from), first(params.to)),
        sortBy: (first(params.sort) ?? "relevance") as
          | "relevance"
          | "shipments"
          | "buyers"
          | "lastShipment"
          | "name",
        page: pageNumber(params.page),
        pageSize: 25,
      }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Suppliers" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [results, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Supplier discovery"
        title="Suppliers"
        description="Exporting entities observed in the provider's records, with the buyers they ship to."
      />

      <FilterBar action="/suppliers">
        <Field label="Supplier name">
          <TextField name="q" defaultValue={first(params.q)} placeholder="e.g. ningbo" width="w-52" />
        </Field>
        <Field label="Supplier country">
          <SelectField name="country" defaultValue={first(params.country)} options={COUNTRY_OPTIONS} />
        </Field>
        <Field label="Ships to">
          <SelectField
            name="buyerCountry"
            defaultValue={first(params.buyerCountry)}
            options={COUNTRY_OPTIONS}
          />
        </Field>
        <Field label="Product">
          <TextField name="product" defaultValue={first(params.product)} placeholder="e.g. brake" />
        </Field>
        <Field label="HS code">
          <TextField name="hs" defaultValue={first(params.hs)} placeholder="8708" width="w-24" />
        </Field>
        <Field label="Sort">
          <SelectField name="sort" defaultValue={first(params.sort)} options={SORT_OPTIONS.supplier} />
        </Field>
      </FilterBar>

      <Card>
        {results.items.length === 0 ? (
          <EmptyState
            title="No suppliers match these filters."
            description="The provider returned no exporter records for this combination."
            hints={["Try a shorter name fragment", "Clear the product or HS code filter"]}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Supplier</Th>
                  <Th>Country</Th>
                  <Th align="right">Shipments</Th>
                  <Th align="right">Buyers</Th>
                  <Th>Buyer countries</Th>
                  <Th>Top products</Th>
                  <Th>Last shipment</Th>
                </tr>
              </thead>
              <tbody>
                {results.items.map((row) => (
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
                      <Value>{formatCount(row.shipmentCount)}</Value>
                    </Td>
                    <Td align="right" numeric>
                      <Value>{formatCount(row.buyerCount)}</Value>
                    </Td>
                    <Td>
                      <Value>
                        {orNotAvailable(row.buyerCountries.map((country) => country.name).join(", "))}
                      </Value>
                    </Td>
                    <Td className="max-w-xs">
                      <div className="flex flex-wrap gap-1">
                        {row.topProducts.map((product) => (
                          <Badge key={product}>{product}</Badge>
                        ))}
                      </div>
                    </Td>
                    <Td numeric className="whitespace-nowrap">
                      <Value>{formatDate(row.lastShipmentDate)}</Value>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={results}
              basePath="/suppliers"
              searchParams={flatten(params)}
              label="suppliers"
            />
          </>
        )}
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
