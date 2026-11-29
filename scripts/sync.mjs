// Copies the strategy files into the cloud function. Run `npm run sync` after editing src/strategy.js
import { copyFileSync } from "node:fs";
for (const f of ["data.js", "indicators.js", "strategy.js"]) copyFileSync("src/" + f, "supabase/functions/scan/" + f);
console.log("synced");
