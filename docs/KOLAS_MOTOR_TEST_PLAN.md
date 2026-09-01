# Kolaş Motor A.Ş. — real-provider test plan

The acceptance test for the first live provider integration.

Implementation: [`tests/integration/kolas-motor.integration.test.ts`](../tests/integration/kolas-motor.integration.test.ts)

## Running it

Skipped by default, because it spends real API credits.

```bash
TRADE_DATA_LIVE=volza VOLZA_API_KEY=... npm run test
```

Dry-run the harness against synthetic data first — this proves the workflow
executes end to end before any credential exists:

```bash
TRADE_DATA_LIVE=mock npm run test -- tests/integration
```

Override the company under test:

```bash
TRADE_DATA_LIVE=volza TRADE_DATA_LIVE_COMPANY="Anadolu Aks" npm run test
```

## What the test asserts — and what it must never assert

This is the most important section of this document.

**It does not assert:**

- ❌ "Supplier X must appear in the results"
- ❌ "Kolaş Motor has exactly N shipments"
- ❌ any specific product, country share, quantity, value or date

Those are *answers*, and answers come from the provider. Encoding them here
would turn a data product into a fixture: the test would then pass or fail on
facts about the world rather than on correctness of the code, and — worse —
the expected values would become a de facto hardcoded result set that could
leak into application behaviour.

**It asserts structural correctness:**

| # | Step | Assertion |
| --- | --- | --- |
| 1 | Search company | Returns a page without error. Zero results is a legitimate outcome, meaning no coverage — not a failure. |
| 2 | Resolve company | The query and the returned legal name resolve to each other through `compareCompanyNames` at better than `no_match`, with Turkish folding and legal suffixes handled. |
| 3 | Company profile | Non-null, matches `tradeEntitySchema`, carries `provenance.source` and `provenance.sourceId`. Tax identifier is null when the provider declares that field unavailable. |
| 4 | Import summary | Matches `tradeSummarySchema`; `direction === "import"`; country shares sum to 100% (±0.5). |
| 5 | Suppliers | Matches `supplierRelationshipSchema`; every `normalizedName` equals `normalizeCompanyName(legalName)`; provenance present on each. |
| 6 | Shipments | Match `shipmentSchema`; `source_shipment_id` survives mapping; raw `productDescription` is preserved; a null quantity implies a null unit and a null value implies a null currency. |
| 7 | Duplicate prevention | Two paginated reads deduped by `(source, source_shipment_id)` yield exactly the number of distinct source ids. |
| 8 | Product grouping | Every group retains at least one raw description and has a non-empty label. |
| 9 | Relationships | Supplier edge shipment counts sum to the summary's shipment count. |
| 10 | Shared suppliers | The same edge read from both directions (`getSuppliers` and `getSupplierBuyers`) carries the same weight. |

Step 9 deserves emphasis: if the edges do not add up to the summary, the two
were derived from different record sets. That is the exact class of bug that
silently produces confident, wrong intelligence.

## Capability-aware skipping

Each step is a no-op when the provider does not declare the matching
capability. An adapter with only company search mapped runs steps 1–2 and
skips the rest, so the plan stays usable throughout a phased integration
instead of being all-or-nothing.

## Always-on hygiene checks

Two assertions run regardless of provider, guarding the test itself:

- Every recorded spelling of the company — `Kolaş Motor A.Ş.`,
  `KOLAS MOTOR ANONIM SIRKETI`, `Kolas Motor Anonim Sirketi`, `KOLAŞ MOTOR` —
  normalizes to a single identity core.
- The live suite cannot run unless `TRADE_DATA_LIVE` is explicitly set, so CI
  can never quietly start spending API credits.

## When real data arrives

Once a real payload is captured, the correct move is **not** to add
`expect(suppliers).toContain("...")` here. Instead:

1. Save the redacted payload to `tests/fixtures/volza/<endpoint>.json`.
2. Write a mapping test asserting that the fixture maps to the expected
   *domain shape* — field by field, nulls included.
3. Leave this integration test structural.

The fixture proves the mapping is right. This test proves the workflow holds
against live data. Neither needs to know who Kolaş Motor buys from.

## Definition of done for the live integration

- [ ] Company search returns Kolaş Motor and the resolver matches it
- [ ] Company profile normalizes, with provenance intact
- [ ] Import summary reconciles with supplier edges
- [ ] Shipments carry stable `source_shipment_id` values
- [ ] Duplicate prevention verified across paginated reads
- [ ] Products group while retaining raw descriptions
- [ ] Supplier network answers "who else buys from this supplier?"
- [ ] Undisclosed fields render as N/A in the UI, never as 0
- [ ] `npm run validate:provider -- "Kolaş Motor"` passes every check
