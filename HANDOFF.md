# Handoff

- Branch `development` tracks the GitHub default branch of `kidseib/stremio-vr-cinema`. The original commits `7cfa9a3` and `e745c7f` are published. Last verified predecessor `d6f0cfc9bef33f05ba55056a09d5790b18753f54` passed GitHub Actions with the public media redirect mode.
- This checkpoint adds a local official Stremio link rehearsal. The anonymous create/pending probe passed against the real endpoints. Synthetic tests cover approved retrieval, logout, and the optional loopback-only ClientSim import. The public Worker accepts mock accounts.
- To reproduce with Node.js 24, run `npm ci`, `npm test`, and `npm run stremio:check -- --probe` in `backend/`. Use `npm run db:local`, `npm run dev`, and `npm run test:http` from a second shell for the mock Worker. In Cloud, set `XDG_CONFIG_HOME` to a writable directory if required.
- Next action is to generate and compile the direct native scene in a pinned Unity/Worlds SDK project. Follow docs/TESTING.md for the two-client HTTPS mock acceptance test and compare the two baked URL modes. Separately, use a consented account on a local machine for `npm run stremio:check -- --connect --client-sim`. Record the authenticated and native outcomes separately.
- Still pending are Unity/UdonSharp compilation, ClientSim including loopback support, a Free HTTPS Worker, authenticated Stremio testing, real VRChat synchronization and Quest.
