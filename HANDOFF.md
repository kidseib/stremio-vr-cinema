# Handoff

- Branch `development` tracks `origin/development` on `kidseib/stremio-vr-cinema`, where it is the default. Verified the initial published checkout at `e745c7fa581d4ce598774dc93b2733eabd352a77`.
- This checkpoint adds public redirect routing and an optional HTTPS scene build. Seven backend tests, local Wrangler/D1 HTTP smoke, a Worker bundle dry run, and the Unity asset installer passed. Pending native work is documented in docs/TESTING.md.
- Next implementation action is the separate opt-in local Stremio device-link rehearsal. The official anonymous create/read probe returned a pending response before approval. Keep the resulting key in process memory, read only a bounded library sample, and revoke the device session on exit. Keep the hosted mock Worker and VRChat clients free of real accounts during this checkpoint.
- To reproduce, use Node.js 24 and run `npm ci`, `npm test`, `npm run db:local` and `npm run dev` in `backend/`. In a separate shell run `npm run test:http`. In Cloud, set `XDG_CONFIG_HOME` to a writable directory if needed.
- Still pending are a Free HTTPS Worker, a consented Stremio test account, Unity/UdonSharp compilation, ClientSim, real VRChat synchronization, and Quest.
