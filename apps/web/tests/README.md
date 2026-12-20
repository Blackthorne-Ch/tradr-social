Playwright runs against an already running local application at `http://localhost:3000` (override with `E2E_BASE_URL`). Install its browser with `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an existing Chromium executable.

`npm run test:e2e` verifies the standalone fictitious demo, responsive screens at 320/390/1440 px, keyboard reachability, and Wallet Standard connection without signature, transaction or RPC calls. It does not change the competition clock unless explicitly enabled.

The full competition/security scenario requires a **disposable local PostgreSQL database** that has been migrated and seeded, the application pointed at the same `DATABASE_URL`, and `E2E_ALLOW_DB_CLOCK=1 npm run test:e2e`. This test advances the DB clock through all three rounds, creates test users/plans/follows/results, and leaves that local edition settled. Do not point it at a shared or remote service. Do not run it in parallel with server integration tests. Screenshots are saved to `docs/screenshots/` at the repository root.

These are Chromium simulations of mobile viewports; they do not establish behavior on a physical iPhone or Android device. The wallet is an injected test adapter; no public Solana chain is contacted.
