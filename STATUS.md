# Status

## Milestone 1 foundation

- Working local Worker and D1 mock pairing. Alex and Sam issue separate five-minute, one-use tickets. Versioned mock library payload, revocation, cleanup, rate limits, and generic storage-failure handling are implemented.
- Native UdonSharp library panel and Unity scene builder implemented in source. The panel imports a library into local memory, browses entries, clears or expires them and passes only a baked public VRCUrl to USharpVideo after explicit selection.
- Scene builds can optionally bake versioned, public HTTPS redirect URLs for the same two titles. Production-style direct playback is the default.
- The optional local Stremio harness implements official device linking, bounded library projection, device logout, and loopback-only delivery for a ClientSim experiment.
- Two Creative Commons trailers and an offline public catalog are included by reference. Video is fetched directly from the source host. GitHub Actions configuration covers backend checks.

| Check | Result |
| --- | --- |
| Backend and contracts | 16 tests cover SQLite with production SQL, synthetic Stremio responses, and real loopback ticket delivery |
| Actual Wrangler local HTTP/D1 | Smoke test passed for two library imports, racing redemption, revocation, and public redirect routing |
| Worker bundle | Wrangler deployment dry-run passed |
| Video transport | Both MP4s returned HTTP 206 and decoded as H.264/AAC in ffprobe |
| Redirect transport | curl followed the local Worker HTTP 302 and received HTTP 206. The earlier loopback 302 probe also passed in ffprobe. VRChat redirect handling is pending |
| Official Stremio API | Anonymous create and unapproved read passed live. Account approval, authenticated retrieval and logout still need an authorized test account |
| Unity installer | Copied assets and reproduced the baked media input manifest in a scratch project |
| Unity, UdonSharp compile, generated scene | Pending. Unity unavailable in the current environment |
| ClientSim | Pending |
| VRChat two-client playback, ownership and late join | Pending |
| Standalone Quest | Pending |
| Hosted HTTPS Worker | Pending. No Cloudflare Free account binding available |

The two-player milestone is open until real clients pass docs/TESTING.md. Public real-account pairing, session persistence and addon-backed playback remain future work. The GitHub default branch is `development`.
