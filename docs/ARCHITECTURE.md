# Architecture

## Layers

```
┌─────────────────────────────────────────────────────────────┐
│ src/app/(app)/**            Server Components (pages)       │
│   resolve provider → fetch → render; never import an SDK    │
├─────────────────────────────────────────────────────────────┤
│ src/components/**           Presentation                    │
│   formats values, renders N/A, never computes trade figures │
├─────────────────────────────────────────────────────────────┤
│ src/lib/trade-data/index.ts REGISTRY — the only switch      │
│   getTradeDataProvider() / tryGetTradeDataProvider()        │
├─────────────────────────────────────────────────────────────┤
│ CachingTradeDataProvider    TTL cache · dedup · usage       │
├─────────────────────────────────────────────────────────────┤
│ TradeDataProvider           THE BOUNDARY (provider.ts)      │
├──────────────┬───────────────┬──────────────────────────────┤
│ mock/        │ volza/        │ tradeatlas/                  │
│ synthetic    │ HTTP adapter  │ HTTP adapter                 │
└──────────────┴───────────────┴──────────────────────────────┘
```

**The boundary rule.** Nothing outside `src/lib/trade-data/providers/*` may
import a provider SDK, hit a provider URL, or read a provider API key. Pages
depend on the `TradeDataProvider` interface only. Adding a provider is a new
directory plus one line in the registry — no UI or route changes. The registry
tests assert this.

## Why the provider is an interface, not a client

Commercial trade data is bought, not owned. Providers differ in coverage,
field availability, pricing model and payload shape, and the platform must be
able to switch or run several. If pages called Volza directly, every screen
would encode Volza's payload shape and a provider change would be a rewrite.

The interface also makes honesty structural: `capabilities()` declares what a
provider can actually answer, so the UI can say *"Trade data provider does not
expose supplier-level records for this market"* instead of rendering an empty
table that reads as "no suppliers exist".

## Data flow

```
provider record
   ↓  normalization      Turkish-aware folding, legal-suffix stripping,
   ↓                     product rule matching (raw value preserved)
   ↓  entity resolution  confidence-scored matching; < 0.98 is not merged
   ↓  relationships      company ↔ supplier ↔ product ↔ shipment ↔ country
   ↓  aggregation        shares, trends, product groups — all derived
   ↓  presentation       formatted; missing → N/A
```

Aggregation lives in `src/lib/trade-data/aggregate.ts`, shared by any provider
that can return shipment-level records. Two rules are enforced there:

- **A total is `null` unless at least one contributing record had the field.**
  Summing `null` into `0` would fabricate a measurement.
- **Quantities are only totalled within a single unit.** A group mixing PCS and
  SET reports `null`, because adding them is meaningless.

## Rendering strategy

Pages are React Server Components. Provider calls happen on the server; keys
never reach the browser; filter and page state live in the URL. A filtered
view is therefore one server render and one provider call — not a client-side
refetch loop against a per-record billed API.

Client components are limited to the three places interactivity is required:
the search input, nav active state, and the Recharts trend chart.

## Failure handling

`ProviderError` carries a typed `code`: `not_configured`, `unauthorized`,
`rate_limited`, `quota_exceeded`, `timeout`, `unavailable`, `not_supported`,
`bad_response`, `not_found`. Each maps to user-facing copy in
`describeProviderError()`.

Two structural details matter:

1. **JSX is never constructed inside a `try`/`catch`.** React renders lazily, so
   a render-time throw escapes the catch anyway. Pages fetch through
   `attempt()`, which captures failure as a value, then branch on the result.
2. **Provider construction cannot crash the shell.** The layout resolves the
   provider through `tryGetTradeDataProvider()`, so a missing API key renders
   the page's error state inside a working shell rather than a stack trace.

Failures are never cached — a transient outage must not stick for the TTL.

## API cost control

Commercial trade APIs bill per search and per returned record. Every provider
is wrapped in `CachingTradeDataProvider`, which provides:

| Mechanism | Effect |
| --- | --- |
| TTL cache (default 6h) | Repeat views cost nothing upstream |
| In-flight deduplication | Concurrent identical calls share one request |
| Stable cache keys | Reordered params hit the same entry |
| Usage accounting | Every call recorded: requests, records, cost, cache hit |
| Pagination | Only the visible page is requested |
| Failure passthrough | Errors are not cached |

Usage is visible at `/settings`. The in-memory sink is the development
default; `data_syncs` is the durable one.

## Multi-tenancy

Trade and reference data are shared. Everything user-generated — saved
companies, saved suppliers, searches, notes, tags, alerts — is owned by an
`organization` and protected by row-level security keyed on
`is_org_member()`. The product is designed as SaaS from the schema up; nothing
assumes a single user.

## Directory map

```
src/
  app/(app)/           dashboard, companies, suppliers, shipments,
                       products, search, settings
  components/
    layout/            shell, nav
    trade/             data-source banners, shipment table, chart, filters
    ui/                primitives (Card, StatTile, Table, EmptyState…)
  lib/
    normalize/         text folding, company identity, product rules
    supabase/          server + browser clients (null when unconfigured)
    trade-data/
      types.ts         domain model
      provider.ts      the interface
      aggregate.ts     shared aggregation over shipment records
      cache.ts         TTL cache, dedup, usage accounting
      errors.ts        typed provider failures
      http.ts          fetch wrapper mapping transport/HTTP → ProviderError
      usage.ts         usage sink and totals
      index.ts         registry — the single switch point
      providers/       mock · volza · tradeatlas · base-adapter
supabase/migrations/   schema
scripts/               provider validation harness
tests/                 normalization, provider contract, registry, params
```
