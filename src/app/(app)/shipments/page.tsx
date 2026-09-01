import { dateRange, first, flatten, list, pageNumber, type RawSearchParams } from "@/lib/params";
import { attempt } from "@/lib/attempt";
import { tryGetTradeDataProvider } from "@/lib/trade-data";
import { COUNTRY_OPTIONS, SORT_OPTIONS } from "@/lib/filter-options";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import { Field, FilterBar, SelectField, TextField } from "@/components/trade/filter-bar";
import { Pagination } from "@/components/trade/pagination";
import { ShipmentTable } from "@/components/trade/shipment-table";
import { Card, PageHeader } from "@/components/ui/primitives";

export const metadata = { title: "Shipments" };

export default async function ShipmentsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-[100rem]">
        <PageHeader title="Shipments" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;

  const loaded = await attempt(() =>
    Promise.all([
      provider.getShipments({
        buyerId: first(params.buyer),
        supplierId: first(params.supplier),
        originCountryIds: list(params.origin),
        destinationCountryIds: list(params.destination),
        hsCodes: list(params.hs),
        productQuery: first(params.product),
        dateRange: dateRange(first(params.from), first(params.to)),
        sortBy: (first(params.sort) ?? "date") as "date" | "quantity" | "value",
        sortDirection: (first(params.dir) ?? "desc") as "asc" | "desc",
        page: pageNumber(params.page),
        pageSize: 50,
      }),
      provider.coverage(),
    ]),
  );

  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Shipments" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const [results, coverage] = loaded.data;


  return (
    <div className="mx-auto max-w-[100rem]">
      <PageHeader
        eyebrow="Shipment explorer"
        title="Shipments"
        description="Shipment-level records from the configured provider. Fields the provider does not expose render as N/A — never as zero."
      />

      <FilterBar action="/shipments" hidden={{ buyer: first(params.buyer), supplier: first(params.supplier) }}>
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
        <Field label="Product keyword">
          <TextField name="product" defaultValue={first(params.product)} placeholder="e.g. chamber" />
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
          <SelectField name="sort" defaultValue={first(params.sort)} options={SORT_OPTIONS.shipment} />
        </Field>
        <Field label="Direction">
          <SelectField
            name="dir"
            defaultValue={first(params.dir)}
            width="w-28"
            options={[
              { value: "desc", label: "Descending" },
              { value: "asc", label: "Ascending" },
            ]}
          />
        </Field>
      </FilterBar>

      <Card>
        <ShipmentTable shipments={results.items} />
        <Pagination
          page={results}
          basePath="/shipments"
          searchParams={flatten(params)}
          label="shipments"
        />
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}
