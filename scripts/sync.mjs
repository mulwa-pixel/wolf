// Copies the shared logic into the cloud scanner. Run `npm run sync` after editing strategies or indicators.
import { copyFileSync } from "node:fs";
for (const f of ["indicators.js", "strategy.js", "strategies2.js"]) copyFileSync("src/" + f, "supabase/functions/scan/" + f);
copyFileSync("src/data-once.js", "supabase/functions/scan/data.js"); // the cloud keeps its own per-run connection
console.log("synced");
