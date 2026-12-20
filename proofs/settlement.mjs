const LAMPORTS = /^(0|[1-9][0-9]{0,19})$/;
const U64_MAX = (1n << 64n) - 1n;
function lamports(input) {
  if (typeof input !== "string" || !LAMPORTS.test(input)) throw new Error("Noncanonical lamport amount");
  const parsed = BigInt(input);
  if (parsed > U64_MAX) throw new Error("Amount exceeds u64");
  return parsed;
}

// Accounting preview only; authority, addresses, chain state and finality
// must be verified against the deployed program separately.
export function checkEqualPayoutTotals(input) {
  if (!input || input.fundingAsset !== "SOL") throw new Error("SOL expected");
  const funds = lamports(input.creditedLamports);
  if (!Array.isArray(input.finalizedPayouts) || input.finalizedPayouts.length < 1 ||
      input.finalizedPayouts.length > 10) throw new Error("Expected 1 to 10 payouts");
  const n = BigInt(input.finalizedPayouts.length);
  const quotient = funds / n;
  const remainder = funds % n;
  const seen = new Set();
  if (!quotient) throw new Error("Positive payout per recipient required");
  for (const [index, row] of input.finalizedPayouts.entries()) {
    if (!row || typeof row.wallet !== "string" || !row.wallet ||
        seen.has(row.wallet)) throw new Error("Missing or repeated address");
    seen.add(row.wallet);
    const amount = lamports(row.lamports);
    const expected = quotient + (BigInt(index) < remainder ? 1n : 0n);
    if (amount !== expected) throw new Error("Payout does not match ranked equal split");
  }
  return { recipients: Number(n), reconciledLamports: funds.toString() };
}
