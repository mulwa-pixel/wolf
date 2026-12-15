> **Latest changes:** see [CHANGES.md](CHANGES.md) – new Digits workspace, docked responsive layout, bug fixes.

# Deriv V3 Analyzer (Volatility 75 1s)

## Run it (no experience needed)
1. Install **Node.js LTS** from https://nodejs.org (click the big LTS button, keep clicking Next).
2. Install **VS Code** from https://code.visualstudio.com
3. Unzip this folder. In VS Code: **File > Open Folder** and pick `deriv-v3-analyzer`.
4. Open a terminal: **Terminal > New Terminal**.
5. Type `npm install` and press Enter. Wait until it finishes (1-2 minutes, once only).
6. Type `npm run dev` and press Enter.
7. Open the address it prints (usually http://localhost:5173) in Chrome.

Stop it with Ctrl+C in the terminal.

## Files
- `src/data.js` – gets 5M, 15M, 1H candles from Deriv
- `src/indicators.js` – EMA, RSI, ATR, ADX, swing points
- `src/strategy.js` – the V3 rules, checklist and backtest (change settings in `CFG`)
- `src/main.js` – chart, checklist panel, results

## Using the tools
- Click the chart to add an orange S/R line (saved per market). "Clear S/R" removes them.
- Settings: change V3 numbers, press Apply (saved in your browser). Reset restores the document's values.
- Telegram: create a bot with @BotFather, paste its token and your chat ID, press "Send test".
- Journal: live signals are saved while the page is open; results fill in after expiry. Download CSV anytime.

## Demo bot (demo accounts only)
1. Log in at https://developers.deriv.com, register an app of type **PAT**, and create a token with the trade scope.
2. Paste the token and your App ID. Press **Find account ID** and copy your DEMO account id from the reply.
3. Press **Test Rise** and **Test Fall** once each, and check on Deriv that the direction matches. If Rise shows as Fall, switch "Rise contract type".
4. Only then tick **Auto-trade signals**. The page must stay open. Restart `npm run dev` after updating (new vite.config.js).

# Part 2 – Put it online (GitHub -> Netlify -> Supabase)

## A. Website (GitHub + Netlify)
1. Create an empty repo on github.com (no README). In the project terminal: `git init`, `git add .`, `git commit -m "v3"`, then the 3 commands GitHub shows (`git remote add origin ...`, `git branch -M main`, `git push -u origin main`).
2. On netlify.com: Add new site > Import from Git > pick the repo. Settings are read from `netlify.toml`. Click Deploy.
3. Open the Netlify link on your phone, then browser menu > **Add to Home screen**. It now opens like an app and re-checks when internet returns.

## B. Alerts while the page is closed (Supabase)
1. supabase.com > your project > SQL Editor: paste **Part A** of `supabase/schema.sql` and Run.
2. In the project terminal: `npx supabase login`, then `npx supabase link --project-ref YOUR-REF` (the ref is in your project URL).
3. `npx supabase secrets set TG_TOKEN=your-bot-token TG_CHAT=your-chat-id`
4. `npx supabase functions deploy scan`
5. SQL Editor: edit **Part B** (project URL and anon key from Project Settings > API) and Run. It now scans every 5 minutes and sends Telegram.
6. In the app, open "Cloud signals" and paste the same URL and anon key to see them.

After changing `src/strategy.js`, run `npm run sync` and redeploy the function (cloud uses default settings, not your browser Settings panel).

# Part 3 – Workspace (Phase 1)
1. Supabase > SQL Editor > run **PART A2** at the bottom of `supabase/schema.sql`.
2. Push to GitHub; Netlify redeploys. Open the site: Market watch, Inbox and Account panels appear on the right.
3. Account: Sign up with email + password (confirm the email Supabase sends), then Log in. Your settings, S/R lines and journal now sync between devices (they save every minute).
4. Inbox: shows cloud signals (refreshes every 30 s). "Enable popups" gives browser notifications while the page is open.

# Part 4 – Phases 2-5
1. SQL Editor: run **PART A3** of `supabase/schema.sql`.
2. `npx supabase functions deploy scan` (updated: risk limits, pause, watchlist via `SCAN_SYMBOLS`, default `1HZ75V`).
3. Telegram commands: `npx supabase secrets set TG_SECRET=any-long-random-text`, then `npx supabase functions deploy tgbot --no-verify-jwt`, then open once in the browser:
   `https://api.telegram.org/botYOUR-TOKEN/setWebhook?url=https://YOUR-PROJECT.supabase.co/functions/v1/tgbot&secret_token=THE-SAME-TG_SECRET`
   Now message your bot: /status /signals /stats /pause /resume.
4. After you have signed up yourself: Supabase > Authentication > Sign In / Providers > turn OFF "Allow new users to sign up" so strangers cannot create accounts.

# Part 5 – Playbook strategies (S1, S2A, S2B)
Pick a strategy in the toolbar. The checklist and backtest follow the playbook; the chart stays 5M. Keep one strategy fixed per test block. Alerts, journal and the cloud scanner still run V3 only.

# Part 6 – Cloud logging for all strategies + new look
1. SQL Editor: run **PART A4** of `supabase/schema.sql` (adds a strategy column and moves the scan to every minute).
2. `npm run sync`, then `npx supabase functions deploy scan --no-verify-jwt` and `npx supabase functions deploy tgbot --no-verify-jwt`.
3. Push to GitHub. Themes (Dark/Light/Terminal), overlay toggles and Signals/Cloud/Tools tabs are in the new `index.html`.

# Part 7 – Hound + stability
New **Hound** tab (all volatility indices). Data loading now retries automatically and the page reconnects when you return to the tab. Cloud: to hunt more markets 24/7 run `npx supabase secrets set SCAN_SYMBOLS=1HZ75V,1HZ100V,R_75` (a few at a time; each adds scanning time), then redeploy `scan`.

# Part 8 – Lab, weekly report, MT5 look
1. SQL Editor: run **PART A5** of `supabase/schema.sql` (weekly Telegram report, Sundays 21:00 Nairobi).
2. `npm run sync`, then `npx supabase functions deploy report --no-verify-jwt`, `npx supabase functions deploy tgbot --no-verify-jwt`, `npx supabase functions deploy scan --no-verify-jwt`.
3. New in the app: MT5 Dark theme (default), Bollinger overlay, MACD sub-window, Market state card, Lab tab (per-market stats + deep week-by-week backtest), status bar. Telegram: /report sends the weekly report on demand.

# Part 9 – Signal age, price drift, reason tags
1. SQL Editor: run **PART A6** of `supabase/schema.sql`.
2. `npx supabase functions deploy scan --no-verify-jwt` (Telegram now shows candle-close time and how long you have to act).
3. Inbox rows show FRESH/STALE age, price drift in ATR (flagged LATE past 0.5 ATR) and a reason-tag dropdown. You must be logged in (Tools > Account) to save tags. Edit the STALE seconds near the top of the inbox section in `src/main.js`.

# Part 10 – WOLF upgrade (security, diagnostics, research metrics)
Git: work on a branch: `git checkout -b wolf-upgrade`, test on a Netlify preview, then merge.
1. SQL Editor: edit then run **PART A7** (your email + a cron secret). 2. `npx supabase secrets set CRON_SECRET=the-same-secret`. 3. Redeploy scan, report, tgbot (`--no-verify-jwt`). 4. `npm test` runs indicator tests.

# Part 11 – Charts, indicators, secure Telegram
1. `npx supabase functions deploy notify --no-verify-jwt` (browser alerts now go through it; needs PART A7 run and you logged in as owner). 2. New toolbar: chart type, 1/2/4 charts (saved), Ichimoku, Stochastic. 3. Symbol list loads from Deriv when the API allows.

# Part 12 – Fixes: owner check + server-side demo bot
1. SQL Editor: edit then run **PART A8** (adds the missing permission, re-adds you as owner, creates demo_trades). `select * from app_owner` must show 1 row.
2. `npx supabase secrets set DERIV_PAT=your-token DERIV_APP_ID=your-app-id (optional) DERIV_DEMO_ACCOUNT_ID=your-demo-account-id` (optional: MAX_STAKE=5 MAX_TRADES=5).
3. `npx supabase functions deploy notify --no-verify-jwt` and `npx supabase functions deploy trade --no-verify-jwt`.
4. Push to GitHub. Log in, Tools > Demo bot > Check connection, then Test Rise / Test Fall.

# Part 13 – Demo account is found automatically (GET accounts); expiry must be a whole number (min or sec).

# Part 13 – Troubleshooting
Telegram 401 = bad TG_TOKEN secret. Scanner dot off = cron secret mismatch (see chat). Demo bot panel must show "Check connection" (no Demo account ID field) or the front-end is not deployed yet.

# Part 13 – Troubleshooting
Telegram 401 = bad TG_TOKEN secret. Scanner dot off = cron secret mismatch. Demo bot panel must show "Check connection" (no Demo account ID field) or the front-end is not deployed yet. Expiry accepts seconds (0.35 = 21 s).

# Part 14 – Scanner fix, demo bot per Deriv's template
Cron returns 403 = secret mismatch. In SQL Editor run (use YOUR secret in both): `select cron.unschedule('v3-scan');` then re-run the `cron.schedule('v3-scan', ...)` line from PART A7, and `npx supabase secrets set CRON_SECRET=YOUR-SECRET`. Set Payout to 0.88 in the Backtest panel (saved value of 0.85 stays until you change it).

# Part 15 – Test 2: signal -> demo trade -> Telegram report
1. SQL: run PART A9. 2. Secrets: DERIV_PAT, DERIV_APP_ID, DERIV_DEMO_ACCOUNT_ID, CRON_SECRET (optional AUTO_STAKE=1, MAX_STAKE=5, MAX_AUTO_TRADES=5).
3. Deploy: autotrade, scan, tgbot (all with --no-verify-jwt). 4. Untick Auto-trade in the app (it would double-trade). 5. In Telegram: /auto V3,S1 (off by default; /auto off stops it).

# Part 16 – Look v3, phones, more than one trade at a time
1. Add to the top of src/main.js: `import "./theme.css"; import "./mobile.js";`
2. Risk settings (Supabase secrets, all optional): MAX_OPEN=2 (open demo contracts at once), DAILY_LOSS_STAKES=3 (worst-case daily loss), MAX_LOSS_STREAK=2, MAX_AUTO_TRADES=10, AUTO_STAKE=1, MAX_STAKE=5. Redeploy autotrade and scan.
3. Android: open the site in Chrome > menu > Add to Home screen / Install app.

# Part 16 – Data-collection mode, mobile layout, digits lab
Secrets (optional, defaults in brackets): MAX_OPEN [4] MAX_PER_STRATEGY [5] LOSS_STREAK [3] STRAT_LOSS_CAP [3 stakes] GLOBAL_LOSS_CAP [10 stakes] AUTO_STAKE [1] MAX_STAKE [5] SCAN_LIMITS=off (record every signal). Telegram: /auto ALL.

# Part 17 – Terminal workspace
Desktop (1100px+): tiled layout with market watch left, charts centre, trade ticket + checklist right, tabbed dock below. Phones keep the app layout. Files: src/terminal.js, src/terminal.css (+ two import lines in src/main.js).

# Part 18 – MT5 Web look, robots, take-profit manager
Run PART A10, replace YOUR-CRON-SECRET in the v3-manage cron line, deploy autotrade + scan (--no-verify-jwt), push the front-end. Robots tab: one robot per market+strategy with its own stake, expiry, take profit, stop loss and run period.
