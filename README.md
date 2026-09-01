# Trade Intelligence Platform

B2B trade intelligence. Given a company, the platform answers what it imports,
from which countries, from which foreign suppliers, which products, how often —
and which other companies buy from the same suppliers.

The first target market is Turkish companies importing automotive spare parts
from China. **Nothing in the architecture is automotive-specific.** The same
platform serves food processing, tomato paste, textiles, machinery, packaging,
plastics and electronics: industry knowledge lives in a data-driven product
rule table, never in application logic.

---

## The one rule that shapes everything

**Trade data is never invented.**

- Every figure on screen is computed from records returned by a configured
  trade-data provider.
- A field the provider does not expose renders as `N/A` — never as `0`, never
  as an estimate. `0` asserts a measurement; `null` admits ignorance.
- A provider failure renders a typed error state and shows nothing else. There
  is no fallback dataset that silently stands in for real data.
- The demo dataset is synthetic, uses fictional company names, and the UI marks
  it with a permanent **DEMO DATA — NOT LIVE TRADE DATA** banner.
- AI is allowed to classify and interpret. It is never allowed to answer a
  trade question from its own knowledge.

## Quick start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. No accounts, no API keys, no database: the default
`TRADE_DATA_PROVIDER=mock` serves a synthetic dataset and every screen works.

## Verify

```bash
npm run verify
```

Runs typecheck → lint → tests → production build. Individually:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Validate a provider end to end

```bash
npm run validate:provider -- "Kolaş Motor"
```

Walks the full company-intelligence path — search, resolve, profile, import
summary, suppliers, shipments, product grouping, supplier network — against
whichever provider is configured, and prints what came back. It asserts shape
and internal consistency only; expected supplier names and counts come from the
provider, never from expectations hardcoded in the app.

Against a real provider:

```bash
TRADE_DATA_PROVIDER=volza npm run validate:provider -- "Kolaş Motor"
```

## Configure a provider

Switching data sources is an environment change. No application code changes.

```bash
TRADE_DATA_PROVIDER=mock        # synthetic, no credentials
TRADE_DATA_PROVIDER=volza       # needs VOLZA_API_KEY
TRADE_DATA_PROVIDER=tradeatlas  # needs TRADEATLAS_API_KEY
```

API keys are read server-side only and never reach the browser. See
[docs/PROVIDER_INTEGRATION.md](docs/PROVIDER_INTEGRATION.md) for the checklist
to add or complete an adapter, and
[docs/PROVIDER_COMPARISON.md](docs/PROVIDER_COMPARISON.md) for what each
provider does and does not document.

> **Status: real-provider ready, not integrated.** The Volza and TradeAtlas
> adapters have credentials, transport, error mapping, capability declarations
> and health reporting wired, and both pass the same contract suite the mock
> provider passes. Their per-endpoint response mapping is deliberately **not**
> implemented: Volza's field names need confirming against a real payload, and
> TradeAtlas publishes no API contract at all. Until an operation is mapped it
> fails with `not_supported` and the UI says so, rather than returning a
> plausible guess.

## Provider diagnostics

`/settings/diagnostics` shows, for every registered provider: whether it is
configured, which credentials are present (by environment variable **name** —
never a value), what it can answer, its recent request history, and any last
error.

Building that page makes no billed call: reachability is derived from the
observed request log, not from a probe.

While mapping an adapter, set `TRADE_PROVIDER_DEBUG=true` to keep the last
redacted provider payloads in memory and view them on the same page. Request
headers are never captured, so an `Authorization` header cannot be recorded.
Off by default.

## Provider contract tests

Every provider runs one shared suite —
[`tests/contract/run-provider-contract.ts`](tests/contract/run-provider-contract.ts):

```bash
npm run test -- tests/contract
```

It enforces a two-way rule that keeps capability declarations honest:

| Declared capability | Required behaviour |
| --- | --- |
| `true` | the operation works, and its output matches the domain schema |
| `false` | the operation **must** throw `not_supported` |

The unmapped Volza and TradeAtlas adapters pass today by being honestly
unsupported. Flipping one capability flag makes the suite immediately enforce
the full data contract for that operation, with no test changes.

Alongside it, [`tests/fixtures/contract/`](tests/fixtures/contract) holds
hand-computed aggregation fixtures — company search, company lookup, import
summary, supplier list, shipments, product grouping — that are independent of
any provider and of any real company. They are the shape a real mapping must
produce.

## Connect Supabase (optional)

Supabase is optional in development. Without it the app runs unauthenticated
against the trade-data provider; watchlists, notes, tags and alerts are
disabled and say so.

1. Create a Supabase project.
2. Apply `supabase/migrations/0001_init.sql`.
3. Set in `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```

Row-level security scopes all user-generated data to an organization. Trade and
reference data are shared and readable by any signed-in user; writes happen
server-side with the service role.

## How mock mode works

`MockTradeDataProvider` generates a deterministic synthetic dataset from a
seeded PRNG (11 buyers, 13 suppliers, ~440 shipments, 6 countries, two
unrelated industries) and then **computes** every aggregate from those records
— supplier shares, country shares, product groups, monthly trends. No headline
number is hardcoded. That means the aggregation path the real providers will
use is exercised from day one.

Roughly 10–25% of records deliberately omit quantity, declared value or ports,
so the `N/A` rule is exercised rather than assumed.

## How data is normalized

```
RAW TRADE DATA → NORMALIZATION → ENTITY RESOLUTION → RELATIONSHIPS → INTELLIGENCE
```

**Company names** (`src/lib/normalize/company.ts`). Turkish-aware folding
(`ı İ ş ğ ü ö ç` → ASCII, handling the dotless I correctly), punctuation
collapse, then removal of legal and boilerplate tokens. All of these reduce to
the identity core `kolas motor`:

```
Kolaş Motor Anonim Şirketi
Kolaş Motor A.Ş.
KOLAS MOTOR ANONIM SIRKETI
Kolas Motor A.S.
```

**Products** (`src/lib/normalize/product.ts`). A data-driven rule table groups
raw customs descriptions into concepts. "Brake Chamber Brake Room Used in Brake
Systems", "BRAKE CHAMBER T24 FOR COMMERCIAL VEHICLE" and "Brake chamber for
vehicle, spare part" all group under **Brake Chamber** — and every raw
description is preserved and shown alongside the group. An unmatched
description stays unclassified under its own wording rather than being forced
into a bucket. A source HS code always wins over the rule's indicative one.

## How company matching works

```
tokenScore = 0.5 · jaccard(cores) + 0.5 · containment(cores)
score      = 0.7 · tokenScore + 0.3 · levenshteinRatio(cores)
```

Equal token multisets short-circuit to `1.0` — word order carries no identity,
and trade feeds reorder constantly. Containment offsets Jaccard's over-penalty
when a short trade name sits inside a longer legal name. Edit distance is the
smallest term; it only keeps transliteration variants close.

| Score   | Level       | Action                            |
| ------- | ----------- | --------------------------------- |
| 1.0     | `exact`     | auto-merge as alias               |
| ≥ 0.98  | `high`      | auto-merge as alias               |
| ≥ 0.85  | `probable`  | queue for human review            |
| ≥ 0.65  | `uncertain` | queue for human review            |
| < 0.65  | `no_match`  | separate entities                 |

Deliberately conservative: merging two distinct importers corrupts the
relationship graph, which is the product's core asset.

## Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, provider boundary, caching and cost control |
| [DATA_MODEL.md](docs/DATA_MODEL.md) | Schema, why one entity table, nullability, RLS |
| [PROVIDER_INTEGRATION.md](docs/PROVIDER_INTEGRATION.md) | Adding or completing an adapter |
| [API.md](docs/API.md) | The `TradeDataProvider` contract, method by method |
| [PROVIDER_COMPARISON.md](docs/PROVIDER_COMPARISON.md) | Volza vs TradeAtlas, documented facts only |
| [KOLAS_MOTOR_TEST_PLAN.md](docs/KOLAS_MOTOR_TEST_PLAN.md) | Live-integration acceptance test |
| [ROADMAP.md](docs/ROADMAP.md) | Phases, what is done, what is not |

## Stack

Next.js 16 (App Router, React 19) · TypeScript strict · Tailwind CSS v4 ·
Supabase (Postgres + Auth) · Zod · Recharts · Vitest
