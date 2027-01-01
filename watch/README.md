# The watch outside Venture

A Cloudflare Worker. Every minute it asks the portal, Supabase Auth and the database whether they answer; when one stops it rings the owner's phone by Web Push, and keeps the record at `/status`. It repairs nothing. The decisions and the reasons: `.claude/rules/portal-wide/watch.md`.

```
src/      index (fetch + cron) · minute (ask → record → send) · check · state · problem · cause · words · push · phone (/phone/*) · access · page (/status) · feed (/feed) · store
migrations/   its own D1
test/     npm run check = types + tests inside workerd + the bundle (nothing is deployed)
```

## Going live

Not done yet. Every step below changes something outside this repository: the owner says yes first. In this order — the watch rings at once for whatever is not there.

1. **The database**: migration `20270101171500_health_ping.sql` on production. Check: `GET /rest/v1/rpc/health_ping` with the publishable key answers a time.
2. **The portal**: merge. Check: `https://erp.houzsventure.com/api/health/live` answers `{ ok, build, at }`.
3. **Cloudflare** — `cd watch && npm ci && npx wrangler login` (the account that holds the `houzsventure.com` zone).
   - Cron Triggers in use in that account (Workers & Pages): the free plan allows 5 for the whole account, and the Houzs ERP's Workers live there too.
   - `npx wrangler d1 create venture-watch`; its id into `wrangler.jsonc` as `database_id`. Then `npx wrangler d1 migrations apply venture-watch --remote`.
4. **Access** (Zero Trust; the free plan covers 50 people, and asks for a card it does not charge; the Cloudflare account needs two-factor sign-in):
   - Login method: One-time PIN (Integrations › Identity providers). A new organisation has Cloudflare's own sign-in alone.
   - Application 1 (Access controls › Applications, *Self-hosted*): `watch.houzsventure.com`, no path; policy *Allow*, the owner's email alone; session 1 month. Under Destinations › *Public path overrides*: `/phone/*` — what the phone's app says; the Worker checks it. (`/phone` alone covers nothing below it.)
   - Application 2: `watch.houzsventure.com`, path `feed`; policy *Service Auth*, the one service token made for it (Access controls › Service credentials): For Claude, below.
   - `/phone/*` is open to the internet, so worth the zone's rate-limiting rule (Security › WAF; a free zone has one: path starts with `/phone`, by IP, over 10 seconds): a flood there uses up the account's 100,000 free requests of the day, and Cloudflare does not say that a cron goes on without them.
5. **The secrets** — names here, values never in a file:

   | Name | What it is |
   |---|---|
   | `WATCH_VAPID_PUBLIC_KEY`, `WATCH_VAPID_PRIVATE_KEY` | the watch's own push identity: `npm run keys` makes and sets both, and prints the public half alone |
   | `SUPABASE_ANON_KEY` | the publishable key every browser already holds. Never the service role's: the Worker refuses to send it |
   | `ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
   | `ACCESS_AUD` | Application 1's AUD tag (Edit › Additional settings) |
   | `OWNER_EMAIL` | the one email `/status` opens for |
   | `FEED_AUD`, `FEED_CLIENT_ID` | Application 2's AUD tag, and its service token's Client ID — never the Client Secret, which only the reader holds. Not set: `/feed` is shut, and nothing else |

   `npx wrangler secret put <NAME>` for each but the first two.
6. **Deploy**: `npx wrangler deploy`. A new cron can take 15 minutes to start. Check, signed out: `/status` leads to Access, never to the page; `/phone/hello` answers the Worker's own 403, not Access's page.
7. **The phone**: on Vercel (Production) `NEXT_PUBLIC_WATCH_URL=https://watch.houzsventure.com` and `NEXT_PUBLIC_WATCH_PUSH_KEY=<the public half>`, and a redeploy. Then, on the phone itself: Finance app › Profile › This phone › *Outage alerts* → *Accept this phone* → sign in → 是我的. A test rings at once; tap it and press 收到: `/status` shows both.

To stop it: `npx wrangler delete`. The portal notices nothing.

## What it costs

Nothing, on the free plan, by what was measured on 2027-01-01: a push costs about 0.5 ms of CPU — a run sends each phone three at the most — and the page as much (the limit is 10 ms a run), 1,440 runs a day (100,000 requests), and D1, were every minute the worst one, about 117,000 rows read a day (of 5,000,000; `/status` left open all day adds 470,000) and 36,000 written (of 100,000; `test/free-plan.test.ts`). The limits are the ACCOUNT's, shared with the Houzs ERP's Workers; if they are used up, Workers Paid is US$5 a month for the account.

## For Claude, every hour — `GET /feed`

The owner's choice of three (2027-01-01): an address that can only be read, with a key of its own that is taken back with one press. The others were a GitHub issue for each problem (the watch would hold a key that writes to the repository) and `wrangler d1 execute` (a login that can also delete).

- **What it says** (`feed.ts`): when the watch last looked — `quiet`: it has stopped, and knows nothing of Venture —, how the three places stand, how many phones can be rung, and every problem open or closed within the week: its evidence, its causes (`sure`, or a guess), where to look and where to press. No phone, no key, no customer.
- **Who may** (`access.ts` › `isReader`): one service token, asked for by Access and by the Worker both. It opens `/feed` and nothing else, not `/status` and not 收到; the owner's sign-in does not open `/feed`.
- **It changes nothing**: a GET alone, and it writes no row.
- **To take it back**: delete the token (Access controls › Service credentials). It lasts a year; then a new one, and its Client ID into `FEED_CLIENT_ID`.

```
curl -s -H "CF-Access-Client-Id: $WATCH_FEED_ID" -H "CF-Access-Client-Secret: $WATCH_FEED_SECRET" https://watch.houzsventure.com/feed
```
