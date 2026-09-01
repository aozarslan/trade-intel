# Data model

Schema: `supabase/migrations/0001_init.sql`.

## Four decisions that shape it

### 1. One entity table, not `suppliers` and `buyers`

A supplier and a buyer are the same kind of thing: a legal entity on a customs
record. Ningbo Yuanhai is a supplier to a Turkish importer and a buyer from its
own upstream vendors. Two tables would duplicate identity and split entity
resolution in half — and entity resolution is what makes the relationship graph
trustworthy.

`companies` is canonical. `suppliers` and `buyers` are **views** over observed
roles:

```sql
create view public.suppliers as
  select distinct c.* from public.companies c
  join public.company_supplier_relationships r on r.supplier_company_id = c.id;
```

### 2. NULL means unknown

Every field a provider may not expose is nullable, with no default. A
`declared_value` of `0` and an undisclosed `declared_value` are different
facts. The UI renders the second as `N/A`.

### 3. Every provider-sourced row is auditable

`source`, `source_*_id`, `created_at`, `updated_at`, `last_synced_at` on
companies, shipments and relationship tables. "Where did this number come from?"
is always answerable.

### 4. Relationships are materialized

`company_supplier_relationships` and friends are derivable from `shipments`,
but are stored so graph queries stay cheap — and so edges survive when a
provider stops exposing shipment-level detail for a market.

## Tables

### Tenancy
| Table | Purpose |
| --- | --- |
| `organizations` | Tenant. Owns all user-generated data. |
| `profiles` | Mirrors `auth.users`. |
| `organization_members` | Membership + role (`owner`/`admin`/`member`/`viewer`). |

### Reference
| Table | Notes |
| --- | --- |
| `countries` | ISO alpha-2 lowercase as id. |
| `hs_codes` | Dotted form; `chapter`/`heading` are generated columns for prefix filtering. |
| `data_sources` | One row per provider, with `is_demo` and `limitations[]` rendered in the UI. |

### Entities
| Table | Notes |
| --- | --- |
| `companies` | `normalized_name` is the identity core. Trigram index for fuzzy search. `unique (source, source_company_id)`. |
| `company_aliases` | Alternative names with `confidence` and `match_level`. Anything below `high` carries `reviewed_by`/`reviewed_at` — uncertain matches are reviewed, not merged. |

### Products
`products` keeps `raw_description` **and** `normalized_description` /
`normalized_label` / `category` / `hs_code`, plus
`classification_method` (`provider` \| `rule` \| `ai`), confidence and
timestamp. Classification never overwrites source data — it annotates it.
When AI classification lands, this is where its output goes, distinguishable
from provider-supplied and rule-derived values.

### Shipments
`shipments` carries buyer, supplier, date, origin/destination, quantity + unit,
declared value + currency, raw description, product link, HS code and ports —
almost all nullable.

**Duplicate prevention:** `unique (source, source_shipment_id)`. The same
provider record can never land twice, however many times a sync runs.

`shipment_items` handles providers that split a shipment into line items.

### Graph
| Table | Answers |
| --- | --- |
| `company_supplier_relationships` | "Who supplies this company?" |
| `company_buyer_relationships` | "Who buys from this company?" |
| `supplier_buyer_relationships` | "Who else buys from this supplier?" |

Each carries shipment counts, first/last dates and rolled-up totals, with a
`check (company_id <> supplier_company_id)` guard against self-edges.

### Operations
`data_syncs` records provider, endpoint, request count, record count, cost
estimate, cache-hit flag, timing and status. This is the durable half of the
usage accounting shown at `/settings`.

### User-generated
`saved_companies`, `saved_suppliers`, `searches` (structured `params jsonb`, so
a saved search replays exactly), `notes`, `tags`, `company_tags`, `alerts`.

`alerts.kind` already covers the intended set — `new_supplier`,
`new_shipment`, `new_product`, `new_source_country`, `activity_change` — so
evaluation can be added later without a migration. No evaluation logic exists
yet; the schema only reserves the shape.

## Row-level security

- Org-owned tables: full access to members only, via `is_org_member()`
  (`security definer`, so the policy does not recurse into itself).
- `company_tags`: membership checked through the parent tag.
- Trade and reference data: readable by any authenticated user. Writes run
  server-side with the service role, which bypasses RLS.

## Indexing

- `gin (normalized_name gin_trgm_ops)` on companies and aliases — fuzzy name
  search without a full scan.
- `(buyer_company_id, shipment_date desc)` and the supplier equivalent — the
  two hot paths on every company and supplier page.
- `hs_codes.heading` generated column — prefix filters like `8708` without
  a functional index on every query.
