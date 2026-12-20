# Security posture

Pre-release, with no live deployment. Do not send SOL to prototype addresses.
No claim of a complete audit or vulnerability-free behavior.

## Trust boundaries

- Off-chain administrator/committee chooses the final ranking once. The
  on-chain program validates count, uniqueness, authority, deadlines and
  accounting, not wallet identity or the fairness of a scoreboard. A malicious
  authority can choose controlled wallets in the one-shot finalization; it
  cannot use a direct withdrawal instruction. Distinct sponsor and finalizer
  addresses do not prove distinct beneficial owners.
- The frontend is not a custody control. Users should verify the cluster, exact
  program build, instructions and addresses in a trusted wallet.
- Upgrade authority is separate from application authority. The stronger
  no-sweep guarantee assumes the verified code is the running code and cannot be
  changed without the disclosed governance process.
- Rent is preserved inside the program account; donations outside the funding
  instruction and any post-finalization unclaimed prizes are intentionally not
  sweepable.
- Clients should use tight decode bounds and finality, reject ambiguous ranking
  JSON, and display no payout claim before signed results are independently
  reproducible.

Report security problems privately to the project's maintainers through GitHub
Private Vulnerability Reporting once enabled. Do not post suspected issues about
an active deployment in public.
