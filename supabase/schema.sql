-- PART A: run once in Supabase > SQL Editor
create table if not exists signals (
  id bigserial primary key, symbol text not null, t bigint not null, dir int not null,
  entry numeric not null, res text, created timestamptz default now(), unique (symbol, t));
alter table signals enable row level security;
create policy "anyone can read signals" on signals for select using (true);

-- PART B: run AFTER you deploy the function. Replace YOUR-PROJECT and YOUR-ANON-KEY.
create extension if not exists pg_cron; create extension if not exists pg_net;
select cron.schedule('v3-scan', '*/5 * * * *', $$
  select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/scan',
    headers := '{"Authorization":"Bearer YOUR-ANON-KEY"}'::jsonb) $$);
