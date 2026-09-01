-- ============================================================================
-- Trade Intelligence Platform — initial schema
--
-- Design notes
--
-- 1. ONE ENTITY TABLE. A supplier and a buyer are the same kind of thing: a
--    legal entity that appears on a customs record. Ningbo X is a supplier to
--    a Turkish importer and a buyer from its own upstream vendors. Splitting
--    them into two tables would duplicate identity and break entity
--    resolution, which is the product's core asset. `companies` is therefore
--    canonical, and `suppliers` / `buyers` are VIEWS over observed roles.
--
-- 2. NULL MEANS UNKNOWN. Every field a provider may not expose is nullable.
--    Nothing defaults to 0 — a zero would assert a measurement that was never
--    made.
--
-- 3. AUDITABILITY. Every provider-sourced row carries source, source_id and
--    last_synced_at so any figure on screen traces back to a provider record.
--
-- 4. MULTI-TENANCY. User-generated objects (saved lists, notes, tags,
--    searches, alerts) belong to an organization and are protected by RLS.
--    Reference/trade data is shared and readable by all authenticated users.
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------

create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create type public.org_role as enum ('owner', 'admin', 'member', 'viewer');

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index organization_members_user_idx on public.organization_members (user_id);

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table public.countries (
  id    text primary key,          -- ISO 3166-1 alpha-2, lowercase
  iso2  text not null unique,
  iso3  text not null unique,
  name  text not null
);

create table public.hs_codes (
  code        text primary key,     -- dotted form, e.g. '8708.30'
  description text not null,
  chapter     text generated always as (left(replace(code, '.', ''), 2)) stored,
  heading     text generated always as (left(replace(code, '.', ''), 4)) stored
);

create index hs_codes_heading_idx on public.hs_codes (heading);

create table public.data_sources (
  id           text primary key,    -- 'mock' | 'volza' | 'tradeatlas'
  label        text not null,
  is_demo      boolean not null default false,
  -- Prose describing what this source does NOT cover. Rendered in the UI.
  limitations  text[] not null default '{}',
  coverage_from date,
  coverage_to   date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Entities
-- ---------------------------------------------------------------------------

create table public.companies (
  id                uuid primary key default gen_random_uuid(),
  legal_name        text not null,
  -- Output of normalizeCompanyName(): the identity core used for matching.
  normalized_name   text not null,
  country_id        text references public.countries (id),
  city              text,
  address           text,
  -- Only populated when the provider legally exposes it.
  tax_identifier    text,
  website           text,
  industry          text,
  source            text not null references public.data_sources (id),
  source_company_id text,
  last_synced_at    timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (source, source_company_id)
);

create index companies_normalized_name_idx on public.companies using gin (normalized_name gin_trgm_ops);
create index companies_country_idx on public.companies (country_id);
create index companies_industry_idx on public.companies (industry);

-- Alternative legal names resolved to the same entity, with the confidence
-- that produced the link. `confidence` below 0.98 must stay unmerged and be
-- reviewed by a human — see src/lib/normalize/company.ts.
create table public.company_aliases (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  alias           text not null,
  normalized_alias text not null,
  confidence      numeric(5, 4) not null,
  match_level     text not null check (match_level in ('exact', 'high', 'probable', 'uncertain')),
  reviewed_by     uuid references auth.users (id),
  reviewed_at     timestamptz,
  source          text references public.data_sources (id),
  created_at      timestamptz not null default now(),
  unique (company_id, normalized_alias)
);

create index company_aliases_normalized_idx on public.company_aliases using gin (normalized_alias gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------

create table public.products (
  id                     uuid primary key default gen_random_uuid(),
  -- Verbatim source description. NEVER overwritten by classification.
  raw_description        text not null,
  normalized_description text not null,
  -- Grouped concept, e.g. 'Brake Chamber'. Null when unclassified.
  normalized_label       text,
  category               text,
  subcategory            text,
  hs_code                text references public.hs_codes (code),
  classification_method  text check (classification_method in ('provider', 'rule', 'ai')),
  classification_confidence numeric(4, 2),
  classified_at          timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (normalized_description)
);

create index products_label_idx on public.products (normalized_label);
create index products_hs_idx on public.products (hs_code);
create index products_desc_trgm_idx on public.products using gin (normalized_description gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Shipments
-- ---------------------------------------------------------------------------

create table public.shipments (
  id                    uuid primary key default gen_random_uuid(),
  buyer_company_id      uuid references public.companies (id) on delete set null,
  supplier_company_id   uuid references public.companies (id) on delete set null,
  shipment_date         date,
  origin_country_id     text references public.countries (id),
  destination_country_id text references public.countries (id),
  quantity              numeric,
  quantity_unit         text,
  declared_value        numeric,
  currency              text,
  product_description   text not null,
  product_id            uuid references public.products (id),
  hs_code               text references public.hs_codes (code),
  port_origin           text,
  port_destination      text,
  source                text not null references public.data_sources (id),
  source_shipment_id    text,
  last_synced_at        timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- Duplicate prevention: the same provider record must never land twice.
  unique (source, source_shipment_id)
);

create index shipments_buyer_date_idx on public.shipments (buyer_company_id, shipment_date desc);
create index shipments_supplier_date_idx on public.shipments (supplier_company_id, shipment_date desc);
create index shipments_hs_idx on public.shipments (hs_code);
create index shipments_origin_idx on public.shipments (origin_country_id);

-- Line items, for providers that break a shipment into multiple products.
create table public.shipment_items (
  id                  uuid primary key default gen_random_uuid(),
  shipment_id         uuid not null references public.shipments (id) on delete cascade,
  line_number         integer,
  product_description text not null,
  product_id          uuid references public.products (id),
  hs_code             text references public.hs_codes (code),
  quantity            numeric,
  quantity_unit       text,
  declared_value      numeric,
  currency            text,
  created_at          timestamptz not null default now()
);

create index shipment_items_shipment_idx on public.shipment_items (shipment_id);

-- ---------------------------------------------------------------------------
-- Relationship graph
--
-- Materialized edges. They are derivable from `shipments`, but are stored so
-- the graph queries ("who else buys from this supplier?") stay cheap, and so
-- edges survive when a provider stops exposing shipment-level detail.
-- ---------------------------------------------------------------------------

create table public.company_supplier_relationships (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  supplier_company_id uuid not null references public.companies (id) on delete cascade,
  shipment_count      integer,
  first_shipment_date date,
  last_shipment_date  date,
  total_quantity      numeric,
  quantity_unit       text,
  total_declared_value numeric,
  currency            text,
  source              text not null references public.data_sources (id),
  last_synced_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (company_id, supplier_company_id, source),
  check (company_id <> supplier_company_id)
);

create index csr_supplier_idx on public.company_supplier_relationships (supplier_company_id);

create table public.company_buyer_relationships (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  buyer_company_id   uuid not null references public.companies (id) on delete cascade,
  shipment_count     integer,
  first_shipment_date date,
  last_shipment_date date,
  total_quantity     numeric,
  quantity_unit      text,
  source             text not null references public.data_sources (id),
  last_synced_at     timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (company_id, buyer_company_id, source),
  check (company_id <> buyer_company_id)
);

create index cbr_buyer_idx on public.company_buyer_relationships (buyer_company_id);

-- The edge that powers competitor intelligence: two buyers sharing a supplier.
create table public.supplier_buyer_relationships (
  id                  uuid primary key default gen_random_uuid(),
  supplier_company_id uuid not null references public.companies (id) on delete cascade,
  buyer_company_id    uuid not null references public.companies (id) on delete cascade,
  shipment_count      integer,
  first_shipment_date date,
  last_shipment_date  date,
  source              text not null references public.data_sources (id),
  last_synced_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (supplier_company_id, buyer_company_id, source)
);

create index sbr_buyer_idx on public.supplier_buyer_relationships (buyer_company_id);

-- Role views. See design note 1 at the top of this file.
create view public.suppliers as
  select distinct c.*
  from public.companies c
  join public.company_supplier_relationships r on r.supplier_company_id = c.id;

create view public.buyers as
  select distinct c.*
  from public.companies c
  join public.company_supplier_relationships r on r.company_id = c.id;

-- ---------------------------------------------------------------------------
-- Provider usage & sync accounting (API cost control)
-- ---------------------------------------------------------------------------

create table public.data_syncs (
  id             uuid primary key default gen_random_uuid(),
  provider       text not null references public.data_sources (id),
  endpoint       text not null,
  request_count  integer not null default 0,
  record_count   integer not null default 0,
  -- Null when the provider does not publish a per-record price.
  cost_estimate  numeric,
  cache_hit      boolean not null default false,
  started_at     timestamptz not null default now(),
  completed_at   timestamptz,
  status         text not null default 'running'
                   check (status in ('running', 'ok', 'error')),
  error_code     text,
  organization_id uuid references public.organizations (id) on delete set null
);

create index data_syncs_provider_started_idx on public.data_syncs (provider, started_at desc);

-- ---------------------------------------------------------------------------
-- User-generated: saved lists, searches, notes, tags, alerts
-- ---------------------------------------------------------------------------

create table public.saved_companies (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (organization_id, company_id)
);

create table public.saved_suppliers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  supplier_company_id uuid not null references public.companies (id) on delete cascade,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (organization_id, supplier_company_id)
);

create table public.searches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_by      uuid references auth.users (id) on delete set null,
  label           text,
  kind            text not null check (kind in ('company', 'supplier', 'shipment', 'product')),
  -- Structured filters, so a saved search replays exactly.
  params          jsonb not null default '{}'::jsonb,
  is_saved        boolean not null default false,
  result_count    integer,
  created_at      timestamptz not null default now()
);

create index searches_org_created_idx on public.searches (organization_id, created_at desc);

create table public.notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  body            text not null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index notes_org_company_idx on public.notes (organization_id, company_id);

create table public.tags (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  label           text not null,
  color           text,
  created_at      timestamptz not null default now(),
  unique (organization_id, label)
);

create table public.company_tags (
  tag_id     uuid not null references public.tags (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (tag_id, company_id)
);

create table public.alerts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_by      uuid references auth.users (id) on delete set null,
  label           text not null,
  -- Alert kinds the architecture must accommodate; evaluation is a later phase.
  kind            text not null check (kind in (
                    'new_supplier', 'new_shipment', 'new_product',
                    'new_source_country', 'activity_change'
                  )),
  company_id      uuid references public.companies (id) on delete cascade,
  supplier_company_id uuid references public.companies (id) on delete cascade,
  params          jsonb not null default '{}'::jsonb,
  is_active       boolean not null default true,
  last_evaluated_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index alerts_org_active_idx on public.alerts (organization_id, is_active);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  target text;
begin
  foreach target in array array[
    'organizations', 'profiles', 'data_sources', 'companies', 'products',
    'shipments', 'company_supplier_relationships', 'company_buyer_relationships',
    'supplier_buyer_relationships', 'notes', 'alerts'
  ]
  loop
    execute format(
      'create trigger %I_touch_updated_at before update on public.%I
         for each row execute function public.touch_updated_at()',
      target, target
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

create or replace function public.is_org_member(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = target_org
      and m.user_id = auth.uid()
  );
$$;

alter table public.organizations            enable row level security;
alter table public.organization_members     enable row level security;
alter table public.profiles                 enable row level security;
alter table public.saved_companies          enable row level security;
alter table public.saved_suppliers          enable row level security;
alter table public.searches                 enable row level security;
alter table public.notes                    enable row level security;
alter table public.tags                     enable row level security;
alter table public.company_tags             enable row level security;
alter table public.alerts                   enable row level security;
alter table public.data_syncs               enable row level security;

create policy organizations_read on public.organizations
  for select to authenticated using (public.is_org_member(id));

create policy organization_members_read on public.organization_members
  for select to authenticated using (user_id = auth.uid() or public.is_org_member(organization_id));

create policy profiles_self on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Org-owned tables share one policy shape: full access for members only.
do $$
declare
  target text;
begin
  foreach target in array array[
    'saved_companies', 'saved_suppliers', 'searches', 'notes', 'tags', 'alerts'
  ]
  loop
    execute format(
      'create policy %I_org_access on public.%I
         for all to authenticated
         using (public.is_org_member(organization_id))
         with check (public.is_org_member(organization_id))',
      target, target
    );
  end loop;
end;
$$;

create policy company_tags_org_access on public.company_tags
  for all to authenticated
  using (exists (select 1 from public.tags t where t.id = tag_id and public.is_org_member(t.organization_id)))
  with check (exists (select 1 from public.tags t where t.id = tag_id and public.is_org_member(t.organization_id)));

create policy data_syncs_org_read on public.data_syncs
  for select to authenticated
  using (organization_id is null or public.is_org_member(organization_id));

-- Trade and reference data are shared. Readable by any signed-in user; writes
-- happen server-side with the service role, which bypasses RLS.
do $$
declare
  target text;
begin
  foreach target in array array[
    'countries', 'hs_codes', 'data_sources', 'companies', 'company_aliases',
    'products', 'shipments', 'shipment_items',
    'company_supplier_relationships', 'company_buyer_relationships',
    'supplier_buyer_relationships'
  ]
  loop
    execute format('alter table public.%I enable row level security', target);
    execute format(
      'create policy %I_read on public.%I for select to authenticated using (true)',
      target, target
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed: reference rows the application always expects to exist
-- ---------------------------------------------------------------------------

insert into public.countries (id, iso2, iso3, name) values
  ('tr', 'TR', 'TUR', 'Türkiye'),
  ('cn', 'CN', 'CHN', 'China'),
  ('de', 'DE', 'DEU', 'Germany'),
  ('it', 'IT', 'ITA', 'Italy'),
  ('in', 'IN', 'IND', 'India'),
  ('es', 'ES', 'ESP', 'Spain')
on conflict (id) do nothing;

insert into public.data_sources (id, label, is_demo, limitations) values
  ('mock', 'Demo dataset (synthetic)', true,
   array['Synthetic records generated for development. Not customs data.']),
  ('volza', 'Volza', false,
   array['Coverage and field availability depend on the subscribed plan.']),
  ('tradeatlas', 'TradeAtlas', false,
   array['Field availability differs per market.'])
on conflict (id) do nothing;
