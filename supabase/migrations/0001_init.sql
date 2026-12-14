-- Kanta: scrap godown inventory.
--
-- Design notes
-- * Every row id is a UUID generated on the phone, so entries made offline can
--   be synced later without duplicates (upsert on id).
-- * Rows are never hard-deleted; deleted_at is set so other phones learn about
--   the deletion on their next sync.
-- * updated_at is always set by the server (trigger) and is what phones use to
--   pull "everything changed since last time".
-- * Weights live in operational tables every member can read. Money (rates,
--   payments, opening balances) lives in separate tables that only the owner
--   and administrators can read. Staff therefore never receive money data,
--   not even in the network response.


-- ── Roles ───────────────────────────────────────────────────────────────────
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  username     text unique,
  role         text not null check (role in ('owner', 'admin', 'staff')),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles
  where id = auth.uid() and active and deleted_at is null
$$;

create or replace function public.is_member() returns boolean
language sql stable as $$ select public.app_role() is not null $$;

create or replace function public.is_manager() returns boolean
language sql stable as $$ select public.app_role() in ('owner', 'admin') $$;

-- The very first person to sign in claims the business as its owner.
create or replace function public.claim_ownership(p_name text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if exists (select 1 from public.profiles where role = 'owner' and deleted_at is null) then
    return coalesce(public.app_role(), 'none');
  end if;
  insert into public.profiles (id, display_name, role)
  values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Owner'), 'owner')
  on conflict (id) do update set role = 'owner', active = true, deleted_at = null;
  return 'owner';
end $$;

-- ── Shared trigger: server-side timestamps ─────────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
  end if;
  return new;
end $$;

-- ── Master data ─────────────────────────────────────────────────────────────
create table public.materials (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  name_hi      text,
  low_stock_kg numeric(14, 3) not null default 0 check (low_stock_kg >= 0),
  sort_order   int not null default 0,
  active       boolean not null default true,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create table public.parties (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('vendor', 'buyer', 'both')),
  name       text not null,
  phone      text,
  place      text,
  notes      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ── Inward: loads arriving at the godown ───────────────────────────────────
create table public.loads (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  party_id   uuid not null references public.parties (id),
  vehicle_no text,
  gross_kg   numeric(14, 3) not null check (gross_kg >= 0),
  tare_kg    numeric(14, 3) not null default 0 check (tare_kg >= 0),
  kind       text not null check (kind in ('sorted', 'mixed')),
  -- Mixed loads: set when sorting is finished; loss_kg is dust/waste.
  sorted_at  timestamptz,
  loss_kg    numeric(14, 3) not null default 0 check (loss_kg >= 0),
  notes      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (gross_kg >= tare_kg)
);

-- Material lines: for a sorted load, what came in; for a mixed load, what
-- sorting produced.
create table public.load_lines (
  id          uuid primary key default gen_random_uuid(),
  load_id     uuid not null references public.loads (id),
  material_id uuid not null references public.materials (id),
  weight_kg   numeric(14, 3) not null check (weight_kg > 0),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- ── Outward: sales leaving the godown ──────────────────────────────────────
create table public.sales (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  party_id   uuid not null references public.parties (id),
  vehicle_no text,
  notes      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.sale_lines (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales (id),
  material_id uuid not null references public.materials (id),
  weight_kg   numeric(14, 3) not null check (weight_kg > 0),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- ── Money: owner and administrators only ───────────────────────────────────
-- Price of a whole load. Sorted loads use per-line rates (load_line_prices);
-- mixed loads use one rate per kg on the net weight.
create table public.load_prices (
  load_id    uuid primary key references public.loads (id),
  mixed_rate numeric(14, 2) check (mixed_rate >= 0),
  extra_cost numeric(14, 2) not null default 0 check (extra_cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.load_line_prices (
  load_line_id uuid primary key references public.load_lines (id),
  rate_per_kg  numeric(14, 2) not null check (rate_per_kg >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create table public.sale_line_prices (
  sale_line_id uuid primary key references public.sale_lines (id),
  rate_per_kg  numeric(14, 2) not null check (rate_per_kg >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create table public.payments (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid not null references public.parties (id),
  date       date not null,
  direction  text not null check (direction in ('paid', 'received')),
  amount     numeric(14, 2) not null check (amount > 0),
  mode       text not null default 'cash' check (mode in ('cash', 'bank', 'upi', 'cheque', 'other')),
  note       text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Balance carried over from before Kanta. Positive: they owe us. Negative: we owe them.
create table public.party_openings (
  party_id   uuid primary key references public.parties (id),
  amount     numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.rates (
  id          uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials (id),
  date        date not null,
  buy_rate    numeric(14, 2) check (buy_rate >= 0),
  sell_rate   numeric(14, 2) check (sell_rate >= 0),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- Physical stock count corrections (e.g. after weighing the whole pile).
create table public.stock_adjustments (
  id          uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials (id),
  date        date not null,
  delta_kg    numeric(14, 3) not null,
  reason      text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- ── Timestamps + indexes for incremental sync ──────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'materials', 'parties', 'loads', 'load_lines', 'sales', 'sale_lines',
    'load_prices', 'load_line_prices', 'sale_line_prices', 'payments', 'party_openings',
    'rates', 'stock_adjustments'
  ] loop
    execute format(
      'create trigger %1$s_touch before insert or update on public.%1$s
         for each row execute function public.touch_updated_at()', t);
    execute format('create index %1$s_updated_at_idx on public.%1$s (updated_at)', t);
    execute format('alter table public.%1$s enable row level security', t);
  end loop;
end $$;

create index load_lines_load_idx on public.load_lines (load_id);
create index sale_lines_sale_idx on public.sale_lines (sale_id);
create index payments_party_idx on public.payments (party_id);

-- ── Row level security ─────────────────────────────────────────────────────
-- profiles: every member sees the team; only the owner changes it (the
-- member-management function uses the service role and checks for owner).
create policy profiles_read on public.profiles for select using (public.is_member());
create policy profiles_owner_write on public.profiles for all
  using (public.app_role() = 'owner') with check (public.app_role() = 'owner');

-- Operational tables: any member reads and records; materials are managed by
-- owner/admin, parties can be added by anyone (a new vendor at the gate).
create policy materials_read on public.materials for select using (public.is_member());
create policy materials_write on public.materials for all
  using (public.is_manager()) with check (public.is_manager());

create policy parties_read on public.parties for select using (public.is_member());
create policy parties_insert on public.parties for insert with check (public.is_member());
create policy parties_update on public.parties for update
  using (public.is_manager() or created_by = auth.uid())
  with check (public.is_manager() or created_by = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['loads', 'load_lines', 'sales', 'sale_lines'] loop
    execute format('create policy %1$s_read on public.%1$s for select using (public.is_member())', t);
    execute format('create policy %1$s_insert on public.%1$s for insert with check (public.is_member())', t);
    -- Any member may correct weights (e.g. staff finishing the sorting of a
    -- load someone else received). Money is in separate tables.
    execute format(
      'create policy %1$s_update on public.%1$s for update
         using (public.is_member()) with check (public.is_member())', t);
  end loop;

  foreach t in array array[
    'load_prices', 'load_line_prices', 'sale_line_prices', 'payments',
    'party_openings', 'rates', 'stock_adjustments'
  ] loop
    execute format(
      'create policy %1$s_manager on public.%1$s for all
         using (public.is_manager()) with check (public.is_manager())', t);
  end loop;
end $$;

grant execute on function public.claim_ownership(text) to authenticated;
grant execute on function public.app_role() to authenticated;
