-- New businesses need the platform owner's approval.
--
-- Someone signing up fills in the business form; that becomes a request (pending). The approver
-- gets an email and approves or rejects it on a page served by the approve-business function
-- (service key). Only on approval is the business created, with the applicant as its owner.
-- Phones can no longer create a business directly.

create table public.business_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references auth.users (id) on delete cascade,
  email          text,
  business_name  text not null check (length(trim(business_name)) > 0),
  kind           text,
  business_phone text,
  address        text,
  city           text,
  state          text,
  pincode        text,
  gstin          text,
  owner_name     text not null check (length(trim(owner_name)) > 0),
  owner_phone    text,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  token_hash     text,
  notified_at    timestamptz,
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  business_id    uuid references public.businesses (id)
);
alter table public.business_requests enable row level security;

-- Applicants see their own request (to show "waiting" or "not approved"); nobody else's.
create policy business_requests_own on public.business_requests for select using (user_id = auth.uid());
grant select on public.business_requests to authenticated;
grant all on public.business_requests to service_role;

-- Business owners the platform owner invited by email: they set up without waiting.
create table public.business_preapprovals (
  email      text primary key check (email = lower(email)),
  invited_at timestamptz not null default now(),
  used_at    timestamptz,
  used_by    uuid references auth.users (id)
);
alter table public.business_preapprovals enable row level security;
revoke all on public.business_preapprovals from anon, authenticated;
grant all on public.business_preapprovals to service_role;

-- Direct creation is closed.
revoke execute on function public.create_business(text, text, text, text, text, text, text, text, text, text) from authenticated, anon, public;

-- Send (or resend, after a rejection or a change) a request. Returns the request id.
create or replace function public.request_business(
  p_business_name text, p_kind text, p_business_phone text, p_address text, p_city text,
  p_state text, p_pincode text, p_gstin text, p_owner_name text, p_owner_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'This login already belongs to a business';
  end if;
  if coalesce(trim(p_business_name), '') = '' then raise exception 'Business name is required'; end if;
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Your name is required'; end if;
  if exists (select 1 from public.business_requests where user_id = auth.uid() and status = 'approved') then
    raise exception 'This request was already approved';
  end if;

  insert into public.business_requests as br (user_id, email, business_name, kind, business_phone, address, city, state,
                                               pincode, gstin, owner_name, owner_phone)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), trim(p_business_name),
          nullif(trim(p_kind), ''), nullif(trim(p_business_phone), ''), nullif(trim(p_address), ''),
          nullif(trim(p_city), ''), nullif(trim(p_state), ''), nullif(trim(p_pincode), ''),
          nullif(upper(trim(p_gstin)), ''), trim(p_owner_name), nullif(trim(p_owner_phone), ''))
  on conflict (user_id) do update set
    business_name = excluded.business_name, kind = excluded.kind, business_phone = excluded.business_phone,
    address = excluded.address, city = excluded.city, state = excluded.state, pincode = excluded.pincode,
    gstin = excluded.gstin, owner_name = excluded.owner_name, owner_phone = excluded.owner_phone,
    status = 'pending', token_hash = null, notified_at = null, decided_at = null, created_at = now()
  returning br.id into r;

  -- Invited by email (and the email is confirmed): approve straight away.
  if exists (
    select 1 from public.business_preapprovals pa join auth.users u on u.id = auth.uid()
    where pa.email = lower(u.email) and pa.used_at is null and u.email_confirmed_at is not null
  ) then
    perform public.approve_business_request(r);
    update public.business_preapprovals
    set used_at = now(), used_by = auth.uid()
    where email = (select lower(email) from auth.users where id = auth.uid());
  end if;
  return r;
end $$;
grant execute on function public.request_business(text, text, text, text, text, text, text, text, text, text) to authenticated;

-- Approval (service key only): creates the business and makes the applicant its founding owner.
create or replace function public.approve_business_request(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  q public.business_requests;
  b uuid;
begin
  select * into q from public.business_requests where id = p_id for update;
  if q.id is null then raise exception 'Request not found'; end if;
  if q.status = 'approved' then return q.business_id; end if;
  if exists (select 1 from public.profiles where id = q.user_id) then
    raise exception 'This login already belongs to a business';
  end if;

  insert into public.businesses (name, kind, phone, email, address, city, state, pincode, gstin, created_by)
  values (q.business_name, q.kind, q.business_phone, q.email, q.address, q.city, q.state, q.pincode, q.gstin, q.user_id)
  returning id into b;
  insert into public.profiles (id, display_name, role, business_id, phone)
  values (q.user_id, q.owner_name, 'owner', b, q.owner_phone);
  update public.business_requests
  set status = 'approved', decided_at = now(), business_id = b, token_hash = null
  where id = q.id;
  return b;
end $$;
revoke execute on function public.approve_business_request(uuid) from public, authenticated, anon;
grant execute on function public.approve_business_request(uuid) to service_role;
