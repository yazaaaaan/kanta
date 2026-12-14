-- Anyone on the team can add a new material while entering a load or sale
-- (a truck brings something not on the list yet). Renaming, reordering and
-- switching materials off stay with owners and admins (materials_write).
create policy materials_insert on public.materials for insert
  with check (public.is_member());
