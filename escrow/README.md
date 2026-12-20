# TRADR TAPE · Native SOL prize escrow

**Prototype for review only. No Solana deployment, no prize pool funded, and not audited.**
This is a sponsor-funded SOL prize vault, **not an AMM**, not a bridge, not a trading
account and not involved in placing orders. The Arena remains free and simulated.
A wallet is optional for spectators/players; only sponsors and winning recipients
sign the relevant escrow transactions. No token mint, participation fee, automated
swap, interest, real market routing, or creator-fee collection is implemented.

## On-chain contract

- One program-owned PDA per (original sponsor, edition ID), derived from
  `["tradr-tape-vault", sponsorPubkeyBytes, editionIdU64LE]`. A schedule and
  independent finalization authority are fixed on initialization. Both timestamps
  must be within 30 days of initialization, with close before the finalization
  deadline. The program clock controls all deadlines.
- `fund`: original sponsor only, positive accounted deposits, and strictly
  before the challenge closes. Fees and rent are not part of the prize.
- `finalize`: fixed authority only; once, from close inclusive to the finalization
  deadline exclusive. Records 1–10 distinct ranked recipients, excluding the
  vault, sponsor, authority and zero address, and a nonzero 32-byte digest of the
  public results. The authority must validate rules, ranking and eligibility
  **off-chain**. GitHub publication and a hash are not proof that the rankings are
  correct.
- `claim`: finalized edition only, recipient signs for its exact zero-based rank
  and can collect once. Each receives floor(funded / count), with the first
  funded mod count ranks receiving one additional lamport. No arbitrary recipient,
  discretionary sweep, payout change, adjustable fee, claim deadline or vault
  close instruction.
- `refund_unfinalized`: only the original sponsor, only if not finalized and the
  fixed finalization deadline has passed. The refund returns accounted funds
  only; it is not allowed after a finalization, even with no claims. The refund
  leaves the vault record in place.
- Claims preserve rent. Use `fund` to deposit: a direct transfer into the vault
  is not counted and has no recovery path in this build. Program-owned PDA
  rent remains locked to preserve audit state. A finalized prize at a lost
  recipient key cannot be recovered. The program makes no fiat-value guarantee.

## Public verification planned for integration

Publish the source, commit hash, exact build lock, IDL, network/program ID if
deployed separately, and per-edition vault address and rules. For each
finalization, publish the exact committed ranking-file bytes, digest algorithm
and display convention, board/version, ranked wallet list with participant
permission, and finalized signatures for funding/finalization/claims.
Show accounted funding, tracked payout values and remainder separately from the
raw PDA balance. Read the correct cluster and PDA, compare the wallet and
ranking digest, and never present local or devnet records as mainnet receipts.
The contract accepts a 32-byte digest and does not compute or authenticate the
off-chain input; client and reviewers must verify it against the bytes.

## Testing

Required host toolchain: Rust stable, Anchor 0.32.1. At project root:

```sh
cargo test --locked --workspace
```

The placeholder program ID is not a deployed address. For a validator build in a
disposable local checkout, generate a fresh local-only keypair, use the matching
program ID across the local config/source/SDK (for example via Anchor keys sync),
and run `anchor build` with its matching Solana tooling. Never commit signing
keys. A host test is not a build of the SBF artifact and does not prove execution
under the Solana runtime.

Before public funds: pin compatible toolchain, build reproducible SBF and IDL;
perform end-to-end local-validator tests for initialization, sponsor- and
authority-only accounts, correct finalization timestamp boundaries, rent,
wallet destination, duplicate claim and full conservation, externally sent
lamports, refund timing, and frontend display from confirmed and finalized
transactions. Run an independent security audit. Use a configured and verified
multi-signer setup for finalization and any deployment/upgrade authority. An
upgrade authority may replace program behavior: disclose who controls it and
review the path to immutability before funding. This Rust program cannot itself
prove the authority address is a multisig.
