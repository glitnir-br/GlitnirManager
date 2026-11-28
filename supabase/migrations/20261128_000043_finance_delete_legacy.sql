-- Preserve the historical delivery when its financial record is removed.
alter table public.vip_deliveries drop constraint if exists vip_deliveries_financial_id_fkey;
alter table public.vip_deliveries add constraint vip_deliveries_financial_id_fkey
  foreign key (financial_id) references public.financas(id) on delete set null;
notify pgrst, 'reload schema';
