-- Adding stock that is already in the godown (opening stock, a stock count) can carry the price it
-- was bought at, so stock value and profit stay right. Corrections leave it empty.
alter table public.stock_adjustments
  add column rate_per_kg numeric(12, 2) check (rate_per_kg is null or rate_per_kg >= 0);
