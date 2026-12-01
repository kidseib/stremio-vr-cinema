# Import API v1

The pairing page at `/` issues tickets for two fixed mock libraries. API responses use `Cache-Control: no-store`. The service accepts no stream URL, upstream credential, or addon URL.

| Method and route | Body | Response |
| --- | --- | --- |
| POST `/v1/imports` | `{"account":"alex"}` or `{"account":"sam"}` | 201 with `url` and `expiresIn` (300 seconds) |
| GET `/v1/library/{ticket}` | None | 200 with a v1 library; 404 for absent, expired, used or revoked tickets |
| POST `/v1/revoke` | `{"ticket":"…"}` | 204, including for a ticket already gone |

POST requests require same-origin JSON. 429 means issue rate exceeded and includes Retry-After. 503 indicates temporary service or storage failure. A consumed GET needs a new ticket if delivery fails.

Use at most 32 entries. Each contains a title (1–120 chars), description (0–300 chars), and public `mediaId` from [media.json](media.json) or null. Unknown media IDs are unavailable for playback. `cacheSeconds` is an integer in [1, 900] and applies only to local memory after receipt. There are no URLs, tokens, user IDs, or display names in the library payload.

Keep the media manifest and Unity editor allowlist aligned. Media IDs resolve to immutable public direct URLs baked at world build. The only account-derived value revealed at playback is the intentionally chosen public video itself.

## Public media redirect experiment

GET and HEAD to the exact `redirectPath` in the static media manifest return HTTP 302 with the listed public HTTPS URL. Each path is versioned and bound to a single media asset. Preserve published IDs and paths when adding media. Unknown paths and query strings are rejected. This route reads no account state and serves no media bytes.

The optional local Stremio rehearsal uses manifest `stremioId` values only for exact movie matches to these trailers. The field is public catalog metadata and never part of an imported library payload.
