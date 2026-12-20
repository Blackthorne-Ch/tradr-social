import test from "node:test";
import assert from "node:assert/strict";
import { checkEqualPayoutTotals } from "./settlement.mjs";

const manifest = (credit, rows) => ({ fundingAsset:"SOL", creditedLamports:credit,
  finalizedPayouts: rows.map(([wallet, lamports]) => ({wallet, lamports})) });
test("integer conservation, including remainder", () => {
  assert.deepEqual(checkEqualPayoutTotals(manifest("10", [["A","4"],["B","3"],["C","3"]])),
    { recipients:3, reconciledLamports:"10" });
});
test("duplicate payout recipient rejected", () => {
  assert.throws(() => checkEqualPayoutTotals(manifest("6", [["A","3"],["A","3"]])));
});
test("over- and under-allocation rejected", () => {
  for (const credit of ["5","7"]) assert.throws(() =>
    checkEqualPayoutTotals(manifest(credit, [["A","3"],["B","3"]])));
});
test("amounts must be canonical u64 decimal strings", () => {
  for (const credit of [10, "-1", "01", "1.5", "18446744073709551616"]) assert.throws(() =>
    checkEqualPayoutTotals(manifest(credit, [["A","1"]])));
});
test("rounding remainder follows ranking order", () => {
  assert.throws(() => checkEqualPayoutTotals(manifest("10", [["A","3"],["B","4"],["C","3"]])));
});
