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

-- PART A6: reason tags on signals (logged-in users may change ONLY the tag column)
alter table signals add column if not exists tag text;
create policy "logged-in can tag" on signals for update to authenticated using (true) with check (true);
grant update (tag) on public.signals to authenticated;

-- PART A7: SECURITY. Run once. Replace YOUR-EMAIL (the account you signed up with) and YOUR-CRON-SECRET (invent a long random text).
create table if not exists app_owner (uid uuid primary key);
alter table app_owner enable row level security;
create policy "own row" on app_owner for select to authenticated using (uid = auth.uid());
grant select on app_owner to authenticated;
insert into app_owner select id from auth.users where email = 'YOUR-EMAIL' on conflict do nothing;
drop policy if exists "logged-in write controls" on controls;
drop policy if exists "logged-in can tag" on signals;
create policy "owner writes controls" on controls for all to authenticated
  using (exists (select 1 from app_owner o where o.uid = auth.uid())) with check (exists (select 1 from app_owner o where o.uid = auth.uid()));
create policy "owner can tag" on signals for update to authenticated
  using (exists (select 1 from app_owner o where o.uid = auth.uid())) with check (exists (select 1 from app_owner o where o.uid = auth.uid()));
select cron.unschedule('v3-scan'); select cron.unschedule('weekly-report');
select cron.schedule('v3-scan', '* * * * *', $$ select net.http_post(url := 'https://iaicsovyfydrhcdjpujd.supabase.co/functions/v1/scan', headers := '{"x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb) $$);
select cron.schedule('weekly-report', '0 18 * * 0', $$ select net.http_post(url := 'https://iaicsovyfydrhcdjpujd.supabase.co/functions/v1/report', headers := '{"x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb) $$);

-- PART A8: FIXES. Run once. Replace YOUR-EMAIL with the email you log in with.
-- The owner check failed because the server role had no permission on app_owner. This grants it.
grant usage on schema public to service_role;
grant all on public.app_owner to service_role;
insert into app_owner (uid) select id from auth.users where lower(email) = lower('YOUR-EMAIL') on conflict do nothing;
select * from app_owner;   -- must show exactly 1 row (your user id). If it is empty, the email does not match an account.
-- Demo trade log + server-side daily limit
create table if not exists demo_trades (id bigserial primary key, at timestamptz default now(), symbol text, type text, stake numeric, contract_id text);
alter table demo_trades enable row level security;
grant all on public.demo_trades to service_role;
grant usage, select on sequence public.demo_trades_id_seq to service_role;

-- PART A9: link signals to the real demo contract and its real result
alter table signals add column if not exists contract_id text;
alter table signals add column if not exists profit numeric;

-- PART A10: robots (one per market + strategy, each with its own stake/limits/take-profit) and contract tracking
create table if not exists bots (id bigserial primary key, symbol text not null, strategy text not null, stake numeric not null default 1, minutes numeric not null default 10,
  take_profit numeric, stop_loss numeric, until timestamptz, enabled boolean not null default true, created timestamptz default now());
alter table bots enable row level security;
create policy "owner manages bots" on bots for all to authenticated
  using (exists (select 1 from app_owner o where o.uid = auth.uid())) with check (exists (select 1 from app_owner o where o.uid = auth.uid()));
grant select, insert, update, delete on public.bots to authenticated; grant all on public.bots to service_role;
grant usage, select on sequence public.bots_id_seq to authenticated, service_role;
alter table signals add column if not exists bot_id bigint, add column if not exists stake numeric, add column if not exists take_profit numeric,
  add column if not exists stop_loss numeric, add column if not exists exit_reason text;
-- take-profit / stop-loss manager: runs every minute and watches open contracts for about 50 seconds
select cron.schedule('v3-manage', '* * * * *', $$ select net.http_post(url := 'https://iaicsovyfydrhcdjpujd.supabase.co/functions/v1/autotrade',
  body := '{"mode":"manage"}'::jsonb, headers := '{"x-cron-secret":"YOUR-CRON-SECRET","Content-Type":"application/json"}'::jsonb) $$);
