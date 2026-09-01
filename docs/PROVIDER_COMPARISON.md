# Provider comparison

Integration requirements for the two candidate commercial providers.

## How to read this document

Every row is one of three things:

| Marking | Meaning |
| --- | --- |
| **Documented** | Stated in the provider's own published documentation. Quoted or linked. |
| **Unknown / requires provider confirmation** | Not published, or not published in enough detail to implement against. |
| **Not applicable** | The provider does not offer this. |

Nothing is marked as supported on the strength of a marketing page, a
third-party review, or a reasonable inference. A capability flag in the code
is only turned on after the operation is mapped against a real payload and
covered by a fixture test — see [PROVIDER_INTEGRATION.md](PROVIDER_INTEGRATION.md).

**No pricing figure below is invented.** Where a price is shown it is quoted
from the provider's own documentation; everything else is marked unknown.

---

## Volza

Official documentation: <https://docs.volza.com>
Last reviewed: 2 September 2026

### Confirmed from the published documentation

| Item | Value |
| --- | --- |
| Base URL | `https://backend.volza.com` |
| Authentication | `Authorization: Bearer <API_KEY>` |
| Key issuance | Volza dashboard → Settings → API Keys ("it will not be shown again") |
| Request format | POST endpoints take JSON bodies; GET endpoints take query strings |
| Response format | JSON with four blocks: `api_request_details`, `api_summary`, `api_records`, `api_pagination` |
| Billing model | Charged **per search** (every call, "even with zero results") **and per record returned** |
| Error codes | 400 bad request · 401 invalid/missing key · 402 insufficient credits · 429 rate limit · 500 server error |

### Documented endpoints

| API | Path | Notes |
| --- | --- | --- |
| Country List | `GET /api/v1/countries/list` | Documented as requiring no authentication. Returns `country_name` / `country_id`. |
| Company Search | `GET /api/v1/companies/search` | Search by name, country, city. Operators: `contains`, `equals`, `startswith`. Paginated. |
| Company Lookup | Documented as an API family | Company profiles, trade statistics, partner networks by company id. Exact path not captured. |
| Company Transaction Summary | Documented as an API family | Aggregated import/export summaries over time. |
| Buyer / Supplier Insights | Documented as an API family | Trade patterns, top partners, market share. |
| Trade Shipments | Documented as an API family | Shipment records filtered by HS code, company, date range, country. |
| Global Shipments | `POST /api/v1/global-shipments` | Documented example body: `hsn_code`, `start_date`, `end_date`. |
| Bulk Export | Documented as an API family | Asynchronous export to Blob Storage, SFTP or email. |
| Country Specific | Documented as an API family | Country-level import/export with per-shipment records. |
| Company Contact | Documented as an API family | Verified emails and phone numbers. |

Paths confirmed above are recorded in code as `VOLZA_ENDPOINTS`
(`src/lib/trade-data/providers/volza/index.ts`) and are **not called** — a path
alone is not enough to map a response.

### Feature matrix

| Feature | Status |
| --- | --- |
| Company search | **Documented** — `GET /api/v1/companies/search`, with `contains`/`equals`/`startswith` operators |
| Company lookup | **Documented** as an API family; exact path and response fields require confirmation |
| Supplier insights | **Documented** as an API family (Buyer / Supplier Insights) |
| Buyer insights | **Documented** as an API family |
| Shipment data | **Documented** (Trade Shipments, Global Shipments, Country Specific) |
| Product data | Unknown / requires provider confirmation — whether product descriptions are returned as free text, and whether any normalization is applied upstream |
| HS code | **Documented** as a filter (`hsn_code` in the Global Shipments example; HS-code filtering stated for Trade Shipments) |
| Country filtering | **Documented** — country ids come from the Country List API and are stated to be "used as input for other Volza APIs" |
| Pagination | **Documented** as present (`api_pagination` block; Company Search states pagination support). Page-size limits, cursor vs offset, and maximum depth are unknown |
| Rate limits | Partially documented — HTTP 429 is a documented error code, but no numeric limit or window is published |
| Authentication | **Documented** — Bearer token |
| Pricing | **Documented model**: per search plus per record, charged even for zero-result searches. Actual per-unit rates for this account: unknown / requires provider confirmation |
| Data coverage | Unknown / requires provider confirmation — country coverage, history depth and field availability are stated to depend on the subscribed plan |
| Company contacts | **Documented** as an API family (Company Contact API) |

### What is still needed before mapping

1. A real response body for each endpoint we intend to use, so the field names
   inside `api_records` can be modelled instead of guessed. **This is the only
   hard blocker.**
2. The exact paths for Company Lookup, Company Transaction Summary, Buyer /
   Supplier Insights and Trade Shipments.
3. Pagination semantics: parameter names, maximum page size, whether the total
   count is exact or estimated, and whether deep paging is capped.
4. The published rate limit (requests per second/minute) so backoff can be
   tuned rather than reactive.
5. Per-unit pricing for this account, to populate `TRADE_DATA_COST_PER_RECORD`.
6. Whether `api_summary` figures are computed over the full result set or only
   the returned page — this determines whether summaries can be trusted
   directly or must be derived from records.
7. Whether shipment records carry a stable per-record identifier. Without one,
   `source_shipment_id` cannot be populated and duplicate prevention across
   paginated reads falls back to a synthesized hash.

---

## TradeAtlas

Official API documentation: **none published.**
Last reviewed: 2 September 2026

The vendor's public site describes a REST API with count and download
capabilities and directs prospective integrators to contact them for technical
documentation. No base URL, authentication scheme, endpoint, parameter or
response shape is confirmable from an official public source.

### Feature matrix

| Feature | Status |
| --- | --- |
| Company search | Unknown / requires provider confirmation |
| Company lookup | Unknown / requires provider confirmation |
| Supplier insights | Unknown / requires provider confirmation |
| Buyer insights | Unknown / requires provider confirmation |
| Shipment data | Unknown / requires provider confirmation |
| Product data | Unknown / requires provider confirmation |
| HS code | Unknown / requires provider confirmation |
| Country filtering | Unknown / requires provider confirmation |
| Pagination | Unknown / requires provider confirmation |
| Rate limits | Unknown / requires provider confirmation |
| Authentication | Unknown / requires provider confirmation |
| Pricing | Unknown / requires provider confirmation |
| Data coverage | Unknown / requires provider confirmation |

The adapter therefore constructs no HTTP client at all. An earlier draft
assumed an `x-api-key` / `x-api-secret` header pair; that was invented and has
been removed. `TRADEATLAS_API_SECRET` no longer exists anywhere in the codebase.

### Questions to send the vendor

Copy this list verbatim into the vendor conversation.

**Access**
1. What is the API base URL?
2. How is the API key presented — HTTP header (which name?), query parameter, or an OAuth-style token exchange?
3. Is there a sandbox or trial endpoint that does not consume quota?

**Endpoints** — for each of: company search, company lookup, importer's suppliers, supplier's buyers, shipment records, product/HS aggregation:
4. What is the path and HTTP method?
5. What are the request parameters and their types?
6. Can we have one real example response per endpoint? (Redacted is fine — we need field names and types, not data.)

**Records**
7. Does each shipment record carry a stable unique identifier that is safe to use as an idempotency key across paginated reads?
8. Which fields can be absent or null, and how is "not disclosed" represented — null, empty string, or a sentinel like `0`? *(This matters more than it sounds: we render undisclosed values as N/A and never as zero.)*
9. Are quantities normalized to a single unit, or is the source unit returned per record?
10. Is the product description the raw customs text, or has it been normalized upstream?

**Operational**
11. What are the rate limits (requests per second/minute) and what does a throttled response look like?
12. How does pagination work — offset or cursor, maximum page size, maximum depth — and is the reported total exact?
13. What are the error status codes and body shape?

**Commercial**
14. What is the pricing model: per search, per record, per seat, or flat?
15. What is the coverage for Türkiye as a destination market — history depth, update frequency, and which fields are available for Turkish import records specifically?

---

## Comparison summary

| | Volza | TradeAtlas |
| --- | --- | --- |
| Public API documentation | Yes | No |
| Base URL known | Yes | No |
| Authentication known | Yes (Bearer) | No |
| Endpoint paths known | Partly | No |
| Response field names known | No | No |
| Billing model known | Yes (per search + per record) | No |
| Ready to map | Blocked on real payloads | Blocked on all documentation |

**Recommendation.** Start with Volza. Its contract is public far enough to
build against, and the single remaining blocker — real response payloads — is
resolved by one API key and a handful of calls. TradeAtlas cannot be started at
all until the vendor supplies documentation, so it should be pursued in
parallel as a commercial conversation rather than an engineering task.

Both adapters already run the same contract suite
(`tests/contract/run-provider-contract.ts`) and pass by being honestly
unsupported, so mapping either one is additive: flip a capability flag, and the
suite immediately enforces the full data contract for that operation.

## Sources

- [Volza API Documentation](https://docs.volza.com/)
- [Volza — Getting Started](https://docs.volza.com/docs/api/getting-started)
- [Volza — Company Search API overview](https://docs.volza.com/docs/api/company-search/overview)
- [Volza Trade Intelligence APIs](https://www.volza.com/trade-intelligence-apis/)
- [TradeAtlas](https://www.tradeatlas.com/en)
- [TradeAtlas — Solutions / Data Packages](https://www.tradeatlas.com/en/solutions-data-packages)
