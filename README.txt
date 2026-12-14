WOLF / DERIV WORKSTATION — DIGIT INTELLIGENCE LAB UPDATE

This is an overlay update for the existing mulwa-pixel/wolf project, not a full replacement project.
It adds a separate historical Digit Intelligence Lab to the existing Lab tab.

INSTALL (Windows / PowerShell)
1. Extract this ZIP.
2. Open PowerShell in the root of your existing wolf project (the folder containing package.json).
3. Run the extracted APPLY-UPDATE.ps1 script from that folder, e.g.:
   powershell -ExecutionPolicy Bypass -File .\path\to\APPLY-UPDATE.ps1
   Or copy the ZIP's files manually and add `import './digits-pro.js';` immediately after `import './digits.js';` in src/main.js.
4. Run:
   npm test
   npm run build
   npm run dev

The script copies two new source files and one test file, then adds one import to src/main.js. It does not replace existing files other than those new paths, and it does not touch Supabase, credentials, or GitHub.

WHAT CHANGED
- A separate digit engine with validated digit extraction, frequency counts, chi-square adequacy checks, lag-1 correlation, and de-duplicated run-event testing.
- A responsive Digit Intelligence Lab card inside the existing Lab tab.
- Sample sizes from 1,000 to 10,000 ticks, configurable run length and barrier, frequency bars, diagnostics and rule hit-rate comparison.
- Explicit caveats: historical statistical anomalies are not predictions or proof of a profitable edge.

IMPORTANT
This update is a research/analysis enhancement. It does not modify the existing auto-trading engine or place orders. Test it on your own copy first. The script is idempotent for the main.js import.
