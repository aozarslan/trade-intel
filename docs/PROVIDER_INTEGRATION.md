# Provider integration

## Current status

| Provider | Credentials | Transport | Error mapping | Response mapping | Contract suite |
| --- | --- | --- | --- | --- | --- |
| `mock` | n/a | n/a | n/a | ✅ complete | ✅ passes fully |
| `volza` | ✅ | ✅ | ✅ | ❌ not implemented | ✅ passes as unsupported |
| `tradeatlas` | ✅ | ❌ no documented contract | ✅ | ❌ not implemented | ✅ passes as unsupported |

All three run the **same** suite (`tests/contract/run-provider-contract.ts`).
The unmapped adapters pass by being honestly unsupported: every capability is
false, so the suite requires every operation to reject with `not_supported`.
Flip one capability flag and the suite immediately starts enforcing the full
data contract for that operation — no test changes needed.

The commercial adapters are honest skeletons. Auth headers, timeouts, HTTP
status → `ProviderError` mapping and usage accounting are real and shared. The
per-endpoint payload mapping is **absent on purpose**: writing it without real
payloads to verify against would mean guessing a contract, and a wrong guess
silently produces plausible, wrong trade data.

Until an operation is mapped it inherits `not_supported` from
`UnmappedTradeDataProvider` and the UI renders "Not exposed by this provider".

## Adding a provider

### 1. Create the adapter

```
src/lib/trade-data/providers/<name>/index.ts
```

Extend `UnmappedTradeDataProvider` — every operation starts as
`not_supported`, so a half-finished adapter fails loudly instead of returning
guesses. Also export a `ProviderDescriptor`, which is what makes the provider
reportable in diagnostics **before** it can be constructed:

```ts
export const myProviderDescriptor: ProviderDescriptor = {
  id: "myprovider",
  label: "My Provider",
  isDemo: false,
  credentials: [
    { envVar: "MYPROVIDER_API_KEY", required: true, description: "..." },
  ],
  capabilities: MY_CAPABILITIES,   // start from NO_CAPABILITIES
  notes: ["Response mapping not implemented yet."],
  documentationUrl: "https://…",
  create: () => MyProvider.fromEnv(),
};
```

```ts
import "server-only";

export class MyProvider extends UnmappedTradeDataProvider {
  readonly id = "myprovider";
  readonly label = "My Provider";

  static fromEnv(): MyProvider {
    const apiKey = process.env.MYPROVIDER_API_KEY;
    if (!apiKey) throw ProviderError.notConfigured("myprovider", ["MYPROVIDER_API_KEY"]);
    return new MyProvider({ apiKey, baseUrl: process.env.MYPROVIDER_API_BASE_URL ?? "..." });
  }

  async coverage(): Promise<CoverageInfo> { /* … */ }
}
```

`import "server-only"` is mandatory. It makes importing the adapter from a
client component a build error, which is what keeps API keys out of the bundle.

### 2. Register it

In `src/lib/trade-data/index.ts`, add the id to `PROVIDER_IDS` and a case in
`construct()`. That is the whole wiring — no UI changes, no route changes.

### 3. Add the environment variables

Document them in `.env.example` and add them to the schema in `src/lib/env.ts`.

## Completing an operation

For each method, in this order:

1. **Capture a real response** into `tests/fixtures/<provider>/<endpoint>.json`.
   Redact anything account-identifying.
2. **Write a Zod schema** for that payload in `providers/<name>/schema.ts`.
   Parse, don't cast — a provider that changes its shape must produce
   `bad_response`, not corrupted data downstream.
3. **Map to domain types.** The checklist:
   - Every field the provider omits maps to `null`, never `0` or `""`.
   - `provenance.source` = your provider id; `sourceId` = the provider's own
     record id; `lastSyncedAt` = when you fetched it.
   - The raw product description is preserved verbatim in
     `productDescription`. Run `classifyProduct()` for `normalizedProduct`, and
     never let a rule's indicative HS code override a source HS code.
   - Company names go through `normalizeCompanyName()` for `normalizedName`.
     The provider's own name stays in `legalName`, untouched.
4. **Override the method** on your adapter. Map the payload to `Shipment[]`
   and reuse the shared aggregation in `lib/trade-data/aggregate.ts`
   (`buildSupplierRelationships`, `buildBuyerRelationships`,
   `summarizeShipments`, `productAggregates`, `dedupeShipments`) rather than
   reimplementing logic the contract tests already pin down.
5. **Flip the matching flag** in `capabilities()` — and only then. The contract
   suite will start enforcing the full data contract for that operation on the
   next run.
6. **Add a fixture test** asserting the mapping, and validate your output
   against the Zod schemas in `lib/trade-data/schema.ts`. Parsing your own
   mapping output turns a silent field-name mistake into a `bad_response`
   error instead of a wrong number on a page.
7. **Run the harness:** `TRADE_DATA_PROVIDER=<name> npm run validate:provider -- "<company>"`.

### Seeing the real payloads

Mapping requires seeing actual responses. Enable capture in development:

```bash
TRADE_PROVIDER_DEBUG=true
```

Redacted response bodies then appear at `/settings/diagnostics`. Request
headers are never captured, so an `Authorization` header cannot be recorded
even by accident; bodies pass through a redactor that strips credential-shaped
keys and masks bearer-token patterns. Off by default, and the diagnostics page
warns loudly if it is left on in a production build.

## Paging and cost

Map the provider's paging onto `Paged<T>`. If it cannot report an exact total,
set `total: null` and drive `hasMore` from its own cursor — the UI renders
"of many" rather than inventing a count.

Do not fetch extra pages to compute a total. Every page costs money.

## Rate limits

Return `ProviderError` with code `rate_limited` and `retryAfter` when the
provider reports one. `providerFetch` already maps HTTP 429 (and reads the
`Retry-After` header), 401/403 → `unauthorized`, 402 → `quota_exceeded`,
5xx → `unavailable`, and aborts → `timeout`.

## Validating against a real company

```bash
TRADE_DATA_PROVIDER=volza npm run validate:provider -- "Kolaş Motor"
```

The harness checks shape and internal consistency — that supplier shipment
counts reconcile with the summary, that country shares sum to 100%, that the
supplier→buyers view agrees with the buyer→suppliers view.

It deliberately does **not** assert supplier names, shipment counts or dates.
Expected results come from the provider. Hardcoding a company's real suppliers
into the codebase would turn a data product into a fixture.
