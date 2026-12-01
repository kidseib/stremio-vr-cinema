# Handoff

- Worktree `/workspace/stremio-vr-cinema`, branch `development`, origin `https://github.com/kidseib/stremio-vr-cinema.git`. Last verified implementation commit `7cfa9a38abbab22b0b0a0a6c6a3690c00a682e14`. It contains the tested backend and the uncompiled Unity source. Run `git status --short` before starting.
- Worktree was clean after the implementation commit. The push dry-run returned repository not found. No incomplete edits remain.
- Current task is the native two-client feasibility test. Backend and contracts pass locally. No live Worker, Unity build, VRChat run or Quest run exists yet.
- Reproduce with Node.js 24 from `backend/` using `npm ci`, `npm test`, `npm run db:local`, then `npm run dev` and `npm run test:http` from a second shell. If Wrangler cannot write its default config directory in Cloud, set `XDG_CONFIG_HOME` to a writable workspace directory.
- Next action is to create the pinned VCC project, import USharpVideo v1.0.1, install the cinema scripts and generate the scene. Compile UdonSharp, test the local offline demo, and run the two-client HTTPS mock procedure in docs/TESTING.md. Record any URL, decoder or synchronization failure as observed.
- Recover publishing by creating or granting access to the requested GitHub repo, then push `development`. Apply the Free-only setup in docs/DEPLOYMENT.md once an authorized account is available.
