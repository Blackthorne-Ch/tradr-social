import { readFile } from "node:fs/promises";
import { checkEqualPayoutTotals } from "./settlement.mjs";

if (process.argv.length !== 3) {
  console.error("Usage: node proofs/check.mjs edition.json");
  process.exitCode = 2;
} else {
  try {
    const input = JSON.parse(await readFile(process.argv[2], "utf8"));
    const result = checkEqualPayoutTotals(input);
    console.log(JSON.stringify({ status:"accounting-only", ...result }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid manifest");
    process.exitCode = 1;
  }
}
