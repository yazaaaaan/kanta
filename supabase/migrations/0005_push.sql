-- Phone and computer notifications. One row per device that turned pop-ups on.
-- People see and manage only their own devices; the notify function (service key)
-- reads everyone's to send alerts.
create table public.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  device       text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

create policy push_own_read on public.push_subscriptions for select
  using (user_id = auth.uid());
create policy push_own_insert on public.push_subscriptions for insert
  with check (user_id = auth.uid() and public.is_member());
create policy push_own_update on public.push_subscriptions for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_own_delete on public.push_subscriptions for delete
  using (user_id = auth.uid());

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
