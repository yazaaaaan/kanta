-- Invite links: an owner picks a role (owner, admin or staff) and gets a link to send,
-- e.g. on WhatsApp. The person opens it, picks their own login, and joins with that role.
-- Only the invites function (service key) touches this table; phones never read it.
-- The link holds a random token; only its SHA-256 is stored, so a database leak can't be
-- turned into working links. Links work once and expire after 7 days.
create table public.invites (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique,
  role         text not null check (role in ('owner', 'admin', 'staff')),
  display_name text,
  created_by   uuid not null references auth.users (id),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  used_at      timestamptz,
  used_by      uuid references auth.users (id),
  revoked_at   timestamptz
);
alter table public.invites enable row level security;
-- No policies: signed-in phones can't see or change invites directly.
revoke all on public.invites from anon, authenticated;
grant all on public.invites to service_role;
