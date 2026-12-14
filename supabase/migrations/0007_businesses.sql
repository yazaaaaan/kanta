-- Many businesses in one Kanta.
--
-- Each business owner signs up, enters their business and personal details, and gets books of
-- their own. Every data row now carries business_id, and a RESTRICTIVE policy on every table
-- pins reads and writes to the caller's business. Restrictive policies are ANDed with the role
-- policies from 0001-0004, so nothing that was allowed inside one business changes, and nothing
-- from another business is ever visible.
--
-- A login belongs to one business (its profile). Invited people join the inviter's business.

-- ── Businesses ──────────────────────────────────────────────────────────────
create table public.businesses (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  kind       text,
  phone      text,
  email      text,
  address    text,
  city       text,
  state      text,
  pincode    text,
  gstin      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger businesses_touch before insert or update on public.businesses
  for each row execute function public.touch_updated_at();
create index businesses_updated_at_idx on public.businesses (updated_at);
alter table public.businesses enable row level security;

alter table public.profiles add column business_id uuid references public.businesses (id);
alter table public.profiles add column phone text;

create or replace function public.current_business() returns uuid
language sql stable security definer set search_path = public as $$
  select business_id from public.profiles
  where id = auth.uid() and active and deleted_at is null
$$;
grant execute on function public.current_business() to authenticated;

-- ── business_id on every data table, backfilled for the books that exist today ──
do $$
declare
  t text;
  b uuid;
  tables text[] := array[
    'materials', 'parties', 'loads', 'load_lines', 'sales', 'sale_lines',
    'load_prices', 'load_line_prices', 'sale_line_prices', 'payments', 'party_openings',
    'rates', 'stock_adjustments'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I add column business_id uuid references public.businesses (id)', t);
  end loop;

  -- Existing data (a single business so far) moves into one business record.
  if exists (select 1 from public.profiles) or exists (select 1 from public.materials) then
    insert into public.businesses (name, created_by)
    values ('My business', (select id from public.profiles where role = 'owner' order by created_at limit 1))
    returning id into b;
    update public.profiles set business_id = b;
    foreach t in array tables loop
      execute format('update public.%I set business_id = %L', t, b);
    end loop;
  end if;

  foreach t in array tables loop
    execute format('alter table public.%I alter column business_id set default public.current_business()', t);
    execute format('alter table public.%I alter column business_id set not null', t);
    execute format('create index %1$s_business_idx on public.%1$s (business_id)', t);
    execute format(
      'create policy %1$s_tenant on public.%1$s as restrictive for all
         using (business_id = public.current_business())
         with check (business_id = public.current_business())', t);
  end loop;
end $$;

-- Team members see only their own business's team.
create policy profiles_tenant on public.profiles as restrictive for select
  using (id = auth.uid() or business_id = public.current_business());

-- Business details: everyone on the team reads them; owners edit them.
create policy businesses_read on public.businesses for select
  using (id = public.current_business());
create policy businesses_owner_update on public.businesses for update
  using (id = public.current_business() and public.app_role() = 'owner')
  with check (id = public.current_business() and public.app_role() = 'owner');
grant select, update on public.businesses to authenticated;
grant all on public.businesses to service_role;

-- A person's own profile: they may read it even before it is active (to show "no access").
-- Names and phone numbers are changed by the owner through the members function, or by the
-- person themselves through update_my_details().
create or replace function public.update_my_details(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles
  set display_name = coalesce(nullif(trim(p_name), ''), display_name),
      phone = nullif(trim(p_phone), '')
  where id = auth.uid();
end $$;
grant execute on function public.update_my_details(text, text) to authenticated;

-- ── Signing up a new business ──────────────────────────────────────────────
-- Replaces claim_ownership: anyone signed in without a team creates their own business and
-- becomes its founding owner. Someone already on a team cannot create a second one.
drop function if exists public.claim_ownership(text);

create or replace function public.create_business(
  p_business_name text, p_kind text, p_business_phone text, p_address text, p_city text,
  p_state text, p_pincode text, p_gstin text, p_owner_name text, p_owner_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'This login already belongs to a business';
  end if;
  if coalesce(trim(p_business_name), '') = '' then raise exception 'Business name is required'; end if;
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Your name is required'; end if;

  insert into public.businesses (name, kind, phone, email, address, city, state, pincode, gstin, created_by)
  values (trim(p_business_name), nullif(trim(p_kind), ''), nullif(trim(p_business_phone), ''),
          (select email from auth.users where id = auth.uid()),
          nullif(trim(p_address), ''), nullif(trim(p_city), ''), nullif(trim(p_state), ''),
          nullif(trim(p_pincode), ''), nullif(upper(trim(p_gstin)), ''), auth.uid())
  returning id into b;

  insert into public.profiles (id, display_name, role, business_id, phone)
  values (auth.uid(), trim(p_owner_name), 'owner', b, nullif(trim(p_owner_phone), ''));
  return b;
end $$;
grant execute on function public.create_business(text, text, text, text, text, text, text, text, text, text) to authenticated;

-- ── Founding owner, per business ───────────────────────────────────────────
create or replace function public.founder_of(p_business uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles
  where role = 'owner' and deleted_at is null and business_id = p_business
  order by created_at asc, id asc
  limit 1
$$;

create or replace function public.founder_id() returns uuid
language sql stable security definer set search_path = public as $$
  select public.founder_of(public.current_business())
$$;

create or replace function public.protect_founder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.id = public.founder_of(old.business_id)
     and auth.uid() is distinct from old.id
     and (new.role is distinct from old.role
          or new.active is distinct from old.active
          or new.deleted_at is distinct from old.deleted_at
          or new.business_id is distinct from old.business_id) then
    raise exception 'The founding owner cannot be changed';
  end if;
  return new;
end $$;

create or replace function public.prevent_founder_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.id = public.founder_of(old.business_id) then
    raise exception 'The founding owner cannot be removed';
  end if;
  return old;
end $$;

-- ── Invites belong to a business ───────────────────────────────────────────
alter table public.invites add column business_id uuid references public.businesses (id);
update public.invites i set business_id = p.business_id from public.profiles p where p.id = i.created_by;
