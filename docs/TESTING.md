# Validation procedure

Record the world build ID, Unity/Worlds versions, client platform/version and per-step outcomes. Use only mock accounts and do not capture ticket URLs.

## Backend and scene generation

1. Run the backend commands in the [README](../README.md). The SQLite suite covers expiry, revocation, origin validation, rate limiting, no-store responses and failure behavior. With Wrangler running, run `npm run test:http` to exercise real local HTTP and emulated D1.
2. Install the pinned Unity dependencies and generate the scene as in the README. Check Unity and UdonSharp consoles for errors. Verify the original player's `ControlsUI` is inactive and the two baked references use only the URLs in `contracts/v1/media.json`. If the prefab reports a missing UdonSharp proxy, let the import/upgrade finish and reopen the project before rebuilding.
3. Enter Play Mode with ClientSim enabled. Confirm input, first/next/previous selection, Clear library and the offline catalog. Try a local ticket first. If ClientSim cannot load loopback, repeat with the HTTPS Worker. Check that malformed-origin input is rejected before download and that expired, replayed and revoked tickets show import failure. Try clearing while a request is pending. Its callback must never restore the cleared library.
4. Verify the Direct MP4 path in ClientSim with the Unity backend. Record HTTP and decoding observations separately. ClientSim provides UI tests and does not prove network synchronization.

## Authorized local Stremio rehearsal

1. In `backend/`, run `npm run stremio:check -- --probe`. This checks the official anonymous link and pending response. On Node.js 24 behind an approved proxy, `NODE_USE_ENV_PROXY=1` enables the inherited proxy settings.
2. In a private interactive terminal, run `npm run stremio:check -- --connect`. Approve the short-lived link on Stremio with a consented test account. Save Big Buck Bunny or Sintel to its library beforehand if you want to exercise the curated trailer match. Record only entry counts, matched trailer counts, and whether logout was confirmed.
3. For a local Unity import, generate the direct-mode scene with pairing origin `http://127.0.0.1:8787`, stop the mock Worker so that port is free, then run `npm run stremio:check -- --connect --client-sim`. Paste the resulting one-use localhost link into the ClientSim panel after approval and logout. Confirm the projected titles load locally, only the curated trailer IDs are playable, and the link cannot be redeemed again. If ClientSim rejects from loopback, record that outcome and use mock fixtures for native transport testing.
4. Inspect diagnostics with mock data first. Leave the test account on the local machine, and keep all device links, import tickets, account data and screenshots of private UI out of logs, issue reports and published worlds.

## Two real VRChat clients

Use a private or Invite-only test instance, two VRChat accounts, and the same Windows build. Use the mock pairing Worker over HTTPS. Enable **Allow Untrusted URLs** on each client if required by the pairing and media domains. For public deployments later, add any required video domain to the world's video allowlist and verify the public-instance policy. [External URLs](https://creators.vrchat.com/worlds/udon/external-urls/).

1. Generate a ticket for Alex in one browser session and Sam in another. Do not click or preview the links. Paste each into its own client's private panel and select **Import**. Check that the fields clear and that A sees Big Buck Bunny while B sees Sintel, with no shared screen activity.
2. Move A to the metadata-only entry, then back. Confirm B's library, selection and page do not change. A must be unable to play the metadata-only entry. Repeat with B.
3. Select **Play for Everyone** on A. Neither client should need a second paste. Confirm both display Big Buck Bunny, then compare their playback positions using a common scene cue or sanitized captures. Target within two seconds after the player settles.
4. Wait at least five seconds, then start Sintel from B. Confirm playback transfers to B's selected title, both screens switch, and A still sees only Alex's library. Have the current owner leave during playback and confirm the remaining client can start a new item.
5. During a fresh playback, join from an empty third client, or have one client leave and rejoin promptly. Confirm the joiner sees the active trailer near the host's timestamp and sees no imported library. Use the longer clip and join early.
6. Clear one library while shared playback is active. Verify only that local library clears. Check local expiry after 15 minutes and replay failure for a used link. Stop the test Worker or block its hostname briefly, then verify **Offline demo** still starts a public trailer.
7. Inspect sanitized SDK/client messages and the sync debug overlay when available. The local library behavior must send no network state. The player may synchronize only public playback URL/state. Record any visibility of bearer URLs in the client log as a blocker for real accounts.

## Quest and redirects

Publish a matching Android build of the same private world. Repeat pairing, one-paste playback, timing, ownership and late join with a Quest headset and a desktop client. If video fails, record whether the SDK reports rate limit, trust rejection, network access, or decoder failure. Repeat the playback matrix with AVPro in a separate test copy if needed.

For the redirect comparison, deploy the updated mock Worker over HTTPS. Generate a baseline scene with direct URLs, then generate a separate scene with **Use public media redirects (experiment)** enabled. Start both titles from the same imported libraries on each build. Compare Unity Video on Windows and Quest, then use AVPro in a separate test copy if needed. Record setting and allowlist behavior for the Worker host and final host, start time, seeking, late joins and range handling. The direct build remains the baseline if the redirect path fails. Confirm that an unknown public media path returns 404.
