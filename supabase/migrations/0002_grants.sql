-- Table privileges. Newer Supabase projects no longer grant these by default.
-- Signed-in people may read, add and change rows; row-level security still
-- decides which rows (staff never see money tables). Rows are soft-deleted
-- (deleted_at), so nobody gets DELETE. Anonymous visitors get nothing.

grant usage on schema public to authenticated, service_role;

grant select, insert, update on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;

grant execute on function public.app_role() to authenticated, service_role;
grant execute on function public.is_member() to authenticated, service_role;
grant execute on function public.is_manager() to authenticated, service_role;
grant execute on function public.claim_ownership(text) to authenticated;

revoke all on all tables in schema public from anon;
