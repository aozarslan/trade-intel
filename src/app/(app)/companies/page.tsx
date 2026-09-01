import { formatCount, formatDate, orNotAvailable } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { dateRange, first, flatten, list, pageNumber, type RawSearchParams } from "@/lib/params";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { COUNTRY_OPTIONS, SORT_OPTIONS } from "@/lib/filter-options";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { Field, FilterBar, SelectField, TextField } from "@/components/trade/filter-bar";
import { Pagination } from "@/components/trade/pagination";
import {
  Card,
  EmptyState,
  EntityLink,
  PageHeader,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Companies" };

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Companies" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  const query = first(params.q);
  const filters = {
    query,
    countryIds: list(params.country),
    counterpartyCountryIds: list(params.supplierCountry),
    industries: list(params.industry),
    hsCodes: list(params.hs),
    productQuery: first(params.product),
    dateRange: dateRange(first(params.from), first(params.to)),
    sortBy: (first(params.sort) ?? "relevance") as "relevance" | "shipments" | "suppliers" | "lastShipment" | "name",
    page: pageNumber(params.page),
    pageSize: 25,
  };

  const loaded = await attempt(() =>
    Promise.all([provider.searchCompanies(filters), provider.coverage()]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Companies" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [results, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Company discovery"
        title="Companies"
        description="Importers with at least one record from the configured provider. Filter by origin country, product or HS code to narrow to a buying profile."
      />

      <FilterBar action="/companies">
        <Field label="Company name">
          <TextField name="q" defaultValue={query} placeholder="e.g. otomotiv" width="w-52" />
        </Field>
        <Field label="Company country">
          <SelectField name="country" defaultValue={first(params.country)} options={COUNTRY_OPTIONS} />
        </Field>
        <Field label="Imports from">
          <SelectField
            name="supplierCountry"
            defaultValue={first(params.supplierCountry)}
            options={COUNTRY_OPTIONS}
          />
        </Field>
        <Field label="Product">
          <TextField name="product" defaultValue={first(params.product)} placeholder="e.g. brake" />
        </Field>
        <Field label="HS code">
          <TextField name="hs" defaultValue={first(params.hs)} placeholder="8708" width="w-24" />
        </Field>
        <Field label="From">
          <TextField name="from" type="date" defaultValue={first(params.from)} width="w-36" />
        </Field>
        <Field label="To">
          <TextField name="to" type="date" defaultValue={first(params.to)} width="w-36" />
        </Field>
        <Field label="Sort">
          <SelectField name="sort" defaultValue={first(params.sort)} options={SORT_OPTIONS.company} />
        </Field>
      </FilterBar>

      <Card padded={false} className="p-4">
        {results.items.length === 0 ? (
          <EmptyState
            title="No companies match these filters."
            description="The provider returned no importer records for this combination of filters."
            hints={[
              "Try widening the date range",
              "Remove the HS code or product filter",
              "Search a shorter part of the company name",
            ]}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Company</Th>
                  <Th>Country</Th>
                  <Th>Industry</Th>
                  <Th align="right">Import shipments</Th>
                  <Th align="right">Suppliers</Th>
                  <Th>Top source</Th>
                  <Th>Last shipment</Th>
                </tr>
              </thead>
              <tbody>
                {results.items.map((row) => (
                  <tr key={row.company.id} className="hover:bg-surface-muted/60">
                    <Td>
                      <EntityLink href={`/companies/${row.company.id}`}>
                        {row.company.legalName}
                      </EntityLink>
                      {row.company.city ? (
                        <span className="block text-[11px] text-ink-faint">{row.company.city}</span>
                      ) : null}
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
                    <Td>
                      <Value>{orNotAvailable(row.topSourceCountry?.name)}</Value>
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
              basePath="/companies"
              searchParams={flatten(params)}
              label="companies"
            />
          </>
        )}
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
