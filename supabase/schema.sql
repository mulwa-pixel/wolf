-- PART A: run once in Supabase > SQL Editor
create table if not exists signals (
  id bigserial primary key, symbol text not null, t bigint not null, dir int not null,
  entry numeric not null, res text, created timestamptz default now(), unique (symbol, t));
alter table signals enable row level security;
create policy "anyone can read signals" on signals for select using (true);
-- permissions (fixes "permission denied for table signals")
grant usage on schema public to anon, authenticated, service_role;
grant select on public.signals to anon, authenticated;
grant all on public.signals to service_role;
grant usage, select on sequence public.signals_id_seq to service_role;

-- PART B: run AFTER you deploy the function. Replace YOUR-PROJECT and YOUR-ANON-KEY.
create extension if not exists pg_cron; create extension if not exists pg_net;
select cron.schedule('v3-scan', '*/5 * * * *', $$
  select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/scan',
    headers := '{"Authorization":"Bearer YOUR-ANON-KEY"}'::jsonb) $$);

-- PART A2 (Phase 1): per-user settings/journal sync. Run once in SQL Editor.
create table if not exists user_data (
  user_id uuid references auth.users on delete cascade, key text, value jsonb, updated timestamptz default now(),
  primary key (user_id, key));
alter table user_data enable row level security;
create policy "own rows" on user_data for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.user_data to authenticated;

-- PART A3 (Phases 2-4): pause switch. Run once in SQL Editor.
create table if not exists controls (key text primary key, value text);
alter table controls enable row level security;
create policy "read controls" on controls for select using (true);
create policy "logged-in write controls" on controls for all to authenticated using (true) with check (true);
grant select on controls to anon, authenticated; grant insert, update on controls to authenticated; grant all on controls to service_role;

-- PART A4 (multi-strategy cloud logging). Run once in SQL Editor.
alter table signals add column if not exists strategy text not null default 'V3';
alter table signals drop constraint if exists signals_symbol_t_key;
alter table signals add constraint signals_symbol_strategy_t_key unique (symbol, strategy, t);
-- scan every minute now (1-minute triggers need it)
select cron.unschedule('v3-scan');
select cron.schedule('v3-scan', '* * * * *', $$
  select net.http_post(url := 'https://iaicsovyfydrhcdjpujd.supabase.co/functions/v1/scan',
    headers := '{"apikey":"sb_publishable_2gossK8LxinqiNYGS1wudw_Z_zl9fxi"}'::jsonb) $$);

-- PART A5: weekly Telegram report, Sundays 18:00 UTC (21:00 Nairobi)
select cron.schedule('weekly-report', '0 18 * * 0', $$
  select net.http_post(url := 'https://iaicsovyfydrhcdjpujd.supabase.co/functions/v1/report',
    headers := '{"apikey":"sb_publishable_2gossK8LxinqiNYGS1wudw_Z_zl9fxi"}'::jsonb) $$);
