# TRADR SOL · TRADR TAPE

La V1 web locale est dans [`apps/web`](apps/web). **Gratuit · Trades simulés · Aucun dépôt.**

→ [Démarrage, règles, import privé et CLI](docs/WEB.md) · [Recette et captures](docs/VALIDATION.md) · [Préparation du déploiement](docs/DEPLOYMENT.md)

`wallet/`, `escrow/` et `proofs/` sont conservés comme références publiques de la baseline `74eab0a451584662f4c37a94e7749cb1dbd8afa8`. Aucun déploiement, mint, ordre, swap ni mouvement de fonds n’est requis ou réalisé par l’application.

---

# TRADR TAPE · Solana Rewards Reference
**Unreleased reference implementation. Local test only. Do not send funds or deploy on mainnet.**

TRADR TAPE is a free simulated replay competition. Connecting a Solana wallet is optional and is not required to enter a round. A connection is not a signature, a transaction, or proof that a logged-in TRADR profile controls the address.

## What's in this repository
- `wallet/`: Wallet Adapter reference UI for the Pit Wall Arena.
- `escrow/`: isolated native-SOL reward escrow reference and tests.
- `proofs/`: public disclosure template and a local accounting checker. The checker validates arithmetic, not the Solana chain.

No live orders, swaps, token mint, liquidity pool, borrowing, leverage, liquidation logic, Pump.fun automation, payment keys, backend credentials or private competition data belong in this repository.

## Funds and authority
This is an isolated reward escrow, not a DEX or shared liquidity pool. A sponsor funds an edition with its own separate budget. Arena scores and costs are simulated and are never reported as money received. A ranking operator is still trusted for the correctness of the off-chain leaderboard. The program can enforce who is authorized to finalize and what happens after finalization; it cannot tell whether a trade thesis or leaderboard score was honest. Put the finalizer and any upgrade authority behind a reviewed multisig for any separately approved production deployment. A public code repository does not tell users what binary is running; publish cluster, program ID, escrow address, source revision and build verification only after performing those checks.

Freeze the eligibility, payout split, cutoff and fallback rules before an edition opens. Pre-finalization timeout handling, funding paths and claim rules are documented in the program source. Never direct a deposit to a bare PDA; always use the validated funding instruction. For an eventual public draw publish a redacted scoreboard report, finalization and payment transaction IDs; do not tie wallet addresses to profiles publicly without clear consent.

## Release gate (not passed)
1. Compile the exact locked release for Solana, validate on a fresh local validator, verify state transitions and every claim/refund boundary, reconcile the accounting and run negative permission tests.
2. Review native-lamport accounting, account ownership, signer constraints, editability and timeout behavior independently. Exercise operational controls with test funds only.
3. Independently validate the web flow on physical iOS/Android; link a recipient only after a domain- and session-bound challenge verified on the server with a short expiry and one-time use, using an established wallet sign-in approach. Never trust a client-submitted wallet address on its own.
4. Redact build artifacts, dev keys, reservations and secrets before publishing. Release source as experimental, not as audited. Plan funding only after a separately reviewed release.

## Local transparency checks
Run `node --test proofs/settlement.test.mjs` to validate the accounting model, or
`node proofs/check.mjs edition.json` on a filled manifest. Amounts are decimal strings in native lamports. Never label the result as on-chain verified from this command alone: an actual public verification must read the edition account on the declared cluster, compare every credited amount, claim and timeout status, and verify transaction finality.
