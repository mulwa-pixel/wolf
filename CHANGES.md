# WOLF – v3 additions
* **Market scanner** (Home + Digits): all markets ranked live by their most unusual digit, mini digit-mix bars, current streak, Over/Even share. Flags only at |z| ≥ 3.6 because 150 digits are tested at once; click a row to open that market. Markets are back-filled with 240 ticks at start-up so it is populated immediately.
* **Alerts** (Digits): streak (over/under or even/odd), same digit repeating, or a digit's share crossing a level; any market or one market; toast + beep + vibration + optional browser notification. Edge-triggered with a cooldown.
* **Favourites**: star a market in the picker; starred markets sort first in the picker, Home grid, Digits strip and scanner.
* **Export**: Digits → ⬇ CSV (epoch, price, last digit for the current sample) and Copy summary.
* **Keyboard**: 1–6 pages, `/` search markets, `[` `]` previous/next market, `?` help.
* **Install app** button (when the browser offers PWA install).

# WOLF – v2 redesign notes

## What changed in this pass (the UI is now an app, not stacked cards)
* **New app shell**: sidebar on desktop, bottom tab bar on phones, pages with `#hash` links (Home, Digits, Chart, Signals, Trade, Tools), a searchable live **market picker** in the top bar, gradient/glass design system, 5 themes, motion that respects "reduce motion".
* **One shared live feed (`src/feed.js`)**. Deriv rejects a second subscription to the same symbol on one connection; the old Digits code did exactly that against the market watch, so live ticks never arrived. Now every part of the UI listens to one hub.
* **Home**: live hero price (flash + counting + sparkline), digit pulse, and a grid of all markets ticking in real time.
* **Digits** (`src/digits.js`): persistent DOM updated per tick – the latest digit pops, the tape slides, rings fill, meters/bars/heat-map/gaps animate; market strip, sample selector, barrier pills, tap-a-digit inspector (Matches/Differs, gap, z), verdict tiles, rule lab, demo trader.
* **Chart**: toolbar with timeframe / chart-type / indicator chips; the "recent candles" zoom is re-applied when the page is first shown.
* Old floating-window layout and market-watch list removed.

## Earlier pass (engine, tests, bug fixes)

## Digits (rebuilt)
* **`src/digit-engine.js`** – pure, tested engine: decimals auto-detected (pip count *or* pip size, never trusts a single field), trailing zeros kept,
  chi-square **with p-value**, per-digit z-scores with a multiple-testing threshold (|z| ≥ 2.81), Over/Under table for every barrier (Deriv maths),
  even/odd & high/low, runs test, streak odds, next-digit transition matrix + independence test, gap ("ticks since") stats, rolling share,
  recent-vs-earlier drift, rule back-test with **70/30 in/out-of-sample split**, payout-margin-aware equity curve, and a conservative plain-language verdict.
* **`src/digit-charts.js`** – SVG/HTML visuals (digit rings, frequency bars with ±2σ noise band, live tape, rolling chart, heat-map, run-length chart, gap bars, Over/Under table, equity curve). All use `viewBox`, so they scale to any screen.
* **`src/digits.js`** – the **Digits** workspace (header switch "📈 Chart | 🔢 Digits"). Live feed buffers ticks while history loads (no gaps/duplicates), follows the market selector, keeps the demo auto-trader (now fires once per run instead of every tick).
* Why the old Digits tab failed: it was injected before the desktop layout was built, so on desktop its panel was thrown away with the old side column; it also relied on `pip_size` being an integer. Both are fixed.

## Layout (no overlaps)
* Removed the floating, draggable windows (`terminal.js/css`) – they sat on top of the chart. Tools are now **docked**.
* Phone: single column, scrollable tab strip, no fixed bars covering content. Tablet: chart + tool panel. Laptop (≥1000px): chart | tools. Large (≥1360px): market watch | chart | tools. Each column scrolls on its own.
* Header cleaned up: market, timeframe, view switch, status; everything else is in an **Options** drawer.
* Demo-bot settings and one-click RISE/FALL now live together in the **Trade** tab.

## Bugs fixed
* Hidden Ichimoku data pushed the time axis 26 candles into the future, leaving a big blank area on every chart – now only loaded while switched on.
* Tapping/scrolling a chart on a phone added stray support/resistance lines – now needs the **Draw S/R** pen to be switched on.
* The 2/4-chart grid ignored the theme; the MACD pane used different time labels from the others – both fixed.
* `desk.js` rewrote the whole Trade tab every few seconds (would erase anything placed inside) – it now only redraws its table.
* Duplicate element ids and three competing patch layers (`digits-ui`, `digits-pro`, `terminal`, `mobile`, `theme.css`) removed; one stylesheet `src/app.css`.
* `npm test` now runs only the real tests (27 passing) and no longer picks up stale copies.

## Deleted (stale or duplicated)
`tests/src/`, `supabase/src/`, `src/sync.mjs`, `src/deriv.test.mjs` (identical copy in `tests/`), `src/terminal.js`, `src/terminal.css`, `src/mobile.js`, `src/mobile.css`, `src/theme.css`, `src/ui.js`, `src/digits-ui.js`, `src/digits-pro.js`, `APPLY-UPDATE.ps1`, `APPLY-THIS-UPDATE.txt`, `README.txt`.
Also delete the old `dist/` folder before building (it is regenerated by `npm run build`).

## Not changed
Strategies, indicators, Supabase functions, schema and cloud logic were reviewed and left as they were.
