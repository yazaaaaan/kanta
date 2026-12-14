-- Several owners. Any owner may make someone else an owner, but:
--   * team records are only changed through the server function (members.ts),
--     never directly from a phone, so the rules below can't be skipped;
--   * the founding owner (the first owner, who set up the godown) can't be
--     demoted, switched off or removed by anyone else.

drop policy if exists profiles_owner_write on public.profiles;

create or replace function public.founder_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles
  where role = 'owner' and deleted_at is null
  order by created_at asc, id asc
  limit 1
$$;

create or replace function public.protect_founder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.id = public.founder_id()
     and auth.uid() is distinct from old.id
     and (new.role is distinct from old.role
          or new.active is distinct from old.active
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'The founding owner cannot be changed';
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_founder on public.profiles;
create trigger profiles_protect_founder before update on public.profiles
  for each row execute function public.protect_founder();

create or replace function public.prevent_founder_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.id = public.founder_id() then
    raise exception 'The founding owner cannot be removed';
  end if;
  return old;
end $$;

drop trigger if exists profiles_no_founder_delete on public.profiles;
create trigger profiles_no_founder_delete before delete on public.profiles
  for each row execute function public.prevent_founder_delete();
