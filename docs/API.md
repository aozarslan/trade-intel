# API

There is no public HTTP API yet. Pages are React Server Components that call
the provider directly on the server — which is why no API key is ever exposed
and why a filtered view costs exactly one provider call.

The internal contract every consumer depends on is `TradeDataProvider`
(`src/lib/trade-data/provider.ts`). It is the API that matters: a REST or
tRPC surface, when it is needed, will be a thin wrapper over it.

## Resolving a provider

```ts
import { getTradeDataProvider, tryGetTradeDataProvider } from "@/lib/trade-data";

const provider = getTradeDataProvider();      // throws if unconstructable
const resolved = tryGetTradeDataProvider();   // returns Attempt<TradeDataProvider>
```

Inside the React tree, always use `tryGetTradeDataProvider()` — a missing API
key must render an error state, not crash the route.

## Methods

| Method | Returns | Purpose |
| --- | --- | --- |
| `capabilities()` | `ProviderCapabilities` | What this provider can answer. Synchronous. |
| `coverage()` | `CoverageInfo` | Source label, last sync, date range, limitations, demo flag. |
| `searchCompanies(params)` | `Paged<CompanySearchResult>` | Company discovery and search. |
| `getCompany(id)` | `Company \| null` | Profile. |
| `getCompanyImportSummary(id, filters?)` | `TradeSummary \| null` | Import headline figures, country shares, top products, trend. |
| `getCompanyExportSummary(id, filters?)` | `TradeSummary \| null` | Same, outbound. |
| `getSuppliers(id, filters?)` | `Paged<SupplierRelationship>` | Suppliers shipping **to** this company. |
| `getBuyers(id, filters?)` | `Paged<BuyerRelationship>` | Buyers receiving **from** this company. |
| `searchSuppliers(params)` | `Paged<SupplierSearchResult>` | Supplier discovery. |
| `getSupplier(id)` | `Supplier \| null` | Profile. |
| `getSupplierBuyers(id, filters?)` | `Paged<BuyerRelationship>` | "Who else buys from this supplier?" |
| `getShipments(params)` | `Paged<Shipment>` | Shipment-level records. |
| `getProducts(params)` | `Paged<ProductAggregate>` | Normalized product groups. |

## Types worth knowing

### `Paged<T>`
```ts
{ items: T[]; page: number; pageSize: number; total: number | null; hasMore: boolean }
```
`total: null` means the provider cannot report an exact count. The UI renders
"of many" rather than inventing one. Page size is clamped to 1–200.

### `TradeFilters`
```ts
{
  dateRange?: { from?: string; to?: string };  // ISO dates, inclusive
  countryIds?: string[];                        // ISO alpha-2, lowercase
  hsCodes?: string[];                           // prefix match: "8708" selects 8708.xx
  productQuery?: string;                        // folded, diacritic-insensitive
  supplierIds?: string[];
  buyerIds?: string[];
  minShipments?: number;
}
```

### `DataProvenance`
On every provider-sourced object:
```ts
{ source: string; sourceId: string | null; lastSyncedAt: string | null }
```

### `CoverageInfo`
Drives the data-source footer on every page and the demo banner:
```ts
{ source, sourceLabel, lastSyncedAt, dateRange, limitations: string[], isDemoData: boolean }
```

### `ProviderCapabilities`
```ts
{
  companyImports, companyExports, supplierBuyers, shipmentLevelRecords,
  quantities, declaredValues, ports, hsCodes, taxIdentifiers, productDiscovery
}
```
All booleans. Pages read these to distinguish *"this provider cannot answer
that"* from *"there is nothing to show"* — two very different empty states.

## Errors

Every method may reject with `ProviderError`:

| Code | Meaning |
| --- | --- |
| `not_configured` | Credentials missing for the selected provider |
| `unauthorized` | Key refused |
| `rate_limited` | Throttled; `retryAfter` may be set |
| `quota_exceeded` | Record credits exhausted |
| `timeout` | No response in time |
| `unavailable` | Provider unreachable or 5xx |
| `not_supported` | Operation not exposed / not yet mapped |
| `bad_response` | Payload failed validation and was discarded |
| `not_found` | No record for this identifier |

`describeProviderError(error)` maps any of these to `{ title, detail, code }`
for display. Nothing in that copy implies data exists.

## Conventions any implementation must honour

1. Unavailable field → `null`. Never `0`, `""`, or an estimate.
2. Raw provider values are preserved next to derived ones.
3. Every record carries `provenance`.
4. Totals stay `null` unless at least one record contributed a value.
5. Quantities are only summed within a single unit.
6. Failures reject; they never resolve to empty-looking success.
