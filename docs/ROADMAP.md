# Roadmap

Status is deliberately conservative: an item is **Done** only if it is
implemented, type-checked, linted, tested and verified running.

## Phase 1 — Foundation ✅ Done

- [x] Next.js 16 / React 19 / TypeScript strict / Tailwind v4 project
- [x] `TradeDataProvider` interface — the single boundary
- [x] Provider registry switched by `TRADE_DATA_PROVIDER`
- [x] Mock provider over a deterministic synthetic dataset
- [x] Caching, request deduplication, usage accounting
- [x] Typed provider errors and honest UI failure states
- [x] Database schema with RLS and multi-tenancy
- [x] Supabase clients (optional — app runs without them)
- [x] Dashboard, company search, company results
- [x] Company/product normalization + entity resolution with confidence scoring
- [x] 57 tests; typecheck, lint and production build pass
- [x] Documentation and `.env.example`; no secrets committed

## Phase 2 — Company intelligence ✅ Done

- [x] Company page: profile, aliases, provenance
- [x] Import summary: shipments, suppliers, source countries, top-country share
- [x] Monthly import activity chart
- [x] Supplier network table with shares and products supplied
- [x] Product intelligence: normalized groups with raw descriptions preserved
- [x] Shipment history with `N/A` for undisclosed fields
- [x] Shipment explorer with filters, sorting and pagination

## Phase 3 — Supplier intelligence 🟡 Mostly done

- [x] Supplier page: profile, activity, destination markets
- [x] "Buyers of this supplier" — the shared-supplier view
- [x] Products supplied, recent shipments
- [x] Supplier search with buyer-country and product filters
- [ ] Interactive relationship graph visualization

The underlying relationships are correct and queryable in both directions
(the provider contract tests assert they reconcile). The graph *visualization*
is intentionally not built yet — it is a presentation of data that already
exists, not a prerequisite for it.

## Phase 4 — Real provider readiness 🟡 Ready, not integrated

Readiness work is complete; the integration itself is blocked on provider data.

- [x] Volza and TradeAtlas adapters: credentials, transport, error mapping
- [x] Capability model (operations + field availability) with two-way enforcement
- [x] `getProviderStatus()` health reporting and `/settings/diagnostics`
- [x] Auditable request log: operation, duration, status code, records, cache, error
- [x] Opt-in redacted raw response capture (`TRADE_PROVIDER_DEBUG`)
- [x] Provider-agnostic contract suite, run by all three providers
- [x] Hand-computed aggregation fixtures independent of any provider
- [x] Kolaş Motor workflow test (structural assertions only, live-gated)
- [x] Validation harness (`npm run validate:provider`)
- [x] Provider comparison documented against official sources only
- [ ] Volza response mapping — **blocked on real payloads**
- [ ] TradeAtlas response mapping — **blocked on vendor documentation**
- [ ] Validation against Kolaş Motor A.Ş. with live credentials
- [ ] Persist provider results into Postgres

## Phase 5 — Discovery ⬜ Not started

- [ ] Structured company discovery ("Turkish importers of automotive spare
      parts from China, last 12 months") as a first-class saved query
- [ ] Supplier discovery with buyer-diversity ranking
- [ ] Similar-company scoring with a documented, explainable formula
- [ ] Competitor intelligence view
- [ ] Opportunity engine: who imports what you sell, from whom, how often

Similarity scoring will ship **with** its formula documented. No arbitrary
percentages.

## Phase 6 — AI ⬜ Not started

- [ ] Natural-language query → structured filters, shown before execution
- [ ] AI product classification (`classification_method = 'ai'`, stored
      alongside rule and provider values, never replacing them)
- [ ] Industry classification
- [ ] Supplier and similar-company explanations

Boundary: AI classifies, interprets and explains. It never answers a trade
question from its own knowledge — it converts the question into filters and
the filters query real records.

## Phase 7 — Commercial SaaS ⬜ Not started

- [ ] Auth flows and organization onboarding
- [ ] Saved companies, notes, tags wired to the UI
- [ ] Alert evaluation and delivery
- [ ] Plans, quotas, billing
- [ ] Durable usage tracking in `data_syncs`

Schema support for all of this exists; no evaluation or billing logic does.

## Known gaps

| Gap | Why |
| --- | --- |
| Volza response mapping | Requires real payloads; guessing field names would produce plausible wrong data |
| TradeAtlas response mapping | No public API contract at all — base URL, auth scheme and endpoints all unknown |
| Auth UI | Supabase optional in dev; login flow is Phase 7 |
| Postgres persistence of provider results | Provider reads are cached in-process; DB write-through is Phase 4 |
| Graph visualization | Relationships correct first, picture second |
| Alert evaluation | Schema reserves the shape only |
