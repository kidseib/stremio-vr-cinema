# Free HTTPS mock pairing

Use a maintainer-owned Cloudflare Workers Free account with D1 Free and a `workers.dev` hostname. Players paste the link from this shared service. Leave billing, all observability, external request logging, preview URLs and Cloudflare Access disabled for this prototype. The URL must be directly reachable by VRChat without an extra cookie or login challenge.

1. Authenticate Wrangler under the authorized Free account and confirm its plan and account ID. From `backend/`, run `npm ci`.
2. Run `npx wrangler d1 create cinema`. Copy `wrangler.jsonc` to the ignored `wrangler.remote.jsonc`, then set the assigned `database_id`, Free account ID (`account_id`), and exact public HTTPS `PUBLIC_ORIGIN` with no trailing slash. Set `workers_dev: true` and keep observability disabled.
3. Apply the migration with `npx wrangler d1 migrations apply cinema --remote --config wrangler.remote.jsonc`.
4. Set `RATE_LIMIT_KEY` to 32 random bytes encoded as hex, via `openssl rand -hex 32 | npx wrangler secret put RATE_LIMIT_KEY --config wrangler.remote.jsonc`. Keep the secret in Cloudflare.
5. Deploy with `npx wrangler deploy --config wrangler.remote.jsonc`. If the Worker already exists for another environment, use a separate name and database. Verify the pairing page loads and run the manual two-client procedure using mock accounts only.

Free quota exhaustion may temporarily block ticket issue and redemption. Players can open **Offline demo** and still use the cinema. A previously imported library remains local until its cache expires or is cleared.
