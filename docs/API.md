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
  operations: {
    companySearch, companyLookup, importSummary, exportSummary,
    supplierInsights, buyerInsights, shipments, productSearch,
    hsCodeSearch, companyContacts, countryFilters
  },
  fields: {
    quantities, declaredValues, ports, hsCodes,
    taxIdentifiers, contactDetails, shipmentLevelRecords
  }
}
```

Operations and fields are split deliberately. A provider can support
`shipments` while never disclosing declared values; without the split, "this
shipment had no value recorded" and "this provider never discloses values"
would collapse into the same unexplained N/A.

The contract suite enforces a two-way rule that keeps the declaration honest:

| Capability | Required behaviour |
| --- | --- |
| `true` | the method must not throw `not_supported` |
| `false` | the method **must** throw `not_supported` |

So a provider can neither advertise something it has not implemented, nor
quietly return data for an operation it has not declared. `OPERATION_CAPABILITY`
maps each interface method to its governing flag, and `supportsOperation()`
is the check pages and tests use.

### `ProviderStatus`

Returned by `getProviderStatus(id)` and `getAllProviderStatuses()` from the
registry — **not** from the provider instance, because status must be
reportable for a provider that cannot be constructed at all.

```ts
{
  id, label, isDemo,
  configured: boolean,
  credentials: { envVar, required, present, description }[],
  capabilities: ProviderCapabilities,
  coverage: CoverageInfo | null,
  reachability: "unknown" | "ok" | "failing" | "not_configured",
  lastSuccessAt, lastErrorAt,
  lastError: { code, message } | null,
  requestCount, cacheHitCount,
  notes: string[]
}
```

Credentials are reported by environment variable **name** with a present/absent
flag. The value is never read into the object, so a status payload cannot leak
a key even if it were serialized to the client by mistake. Building a status
makes no billed call: reachability is derived from observed traffic, never from
a probe.

### `ProviderRequestLogEntry`

Every provider call is logged:

```ts
{
  provider, operation, timestamp, durationMs, success,
  statusCode, recordsReturned, cacheHit, errorCode, errorMessage,
  billableRequests, costEstimate
}
```

`operation` is the domain method name, never a URL — a URL can carry a
credential as a query parameter. `errorMessage` is the mapped copy from
`describeProviderError`, never raw provider output, which can echo a submitted
credential back. There is no field on this type that could hold a key, a
header or a payload.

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
