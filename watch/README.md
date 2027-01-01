# The watch outside Venture

A Cloudflare Worker. Every minute it asks the portal, Supabase Auth and the database whether they answer; when one stops it rings the owner's phone by Web Push, and keeps the record at `/status`. It repairs nothing. The decisions and the reasons: `.claude/rules/portal-wide/watch.md`.

```
src/      index (fetch + cron) · minute (ask → record → send) · check · state · problem · cause · words · push · phone (/phone/*) · access · page (/status) · store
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
4. **Access** (Zero Trust; the free plan covers 50 people, and asks for a card it does not charge):
   - Login method: One-time PIN (Integrations › Identity providers). New organisations do not have it by default.
   - Application 1, self-hosted, `watch.houzsventure.com`, no path: policy *Allow*, the owner's email alone. Session: 1 month.
   - Application 2, self-hosted, `watch.houzsventure.com/phone`: policy *Bypass*, Everyone. What the phone's app says; the Worker checks it. Open to the internet, so worth the zone's rate-limiting rule (Security › WAF; a free zone has one: path starts with `/phone`, by IP, over 10 seconds): a flood there uses up the account's 100,000 free requests of the day, and Cloudflare does not say that a cron goes on without them.
5. **The secrets** — names here, values never in a file:

   | Name | What it is |
   |---|---|
   | `WATCH_VAPID_PUBLIC_KEY`, `WATCH_VAPID_PRIVATE_KEY` | the watch's own push identity: `npm run keys` makes and sets both, and prints the public half alone |
   | `SUPABASE_ANON_KEY` | the publishable key every browser already holds. Never the service role's: the Worker refuses to send it |
   | `ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
   | `ACCESS_AUD` | Application 1's AUD tag (Edit › Additional settings) |
   | `OWNER_EMAIL` | the one email `/status` opens for |

   `npx wrangler secret put <NAME>` for each of the last four.
6. **Deploy**: `npx wrangler deploy`. A new cron can take 15 minutes to start. Check, signed out: `/status` leads to Access, never to the page.
7. **The phone**: on Vercel (Production) `NEXT_PUBLIC_WATCH_URL=https://watch.houzsventure.com` and `NEXT_PUBLIC_WATCH_PUSH_KEY=<the public half>`, and a redeploy. Then, on the phone itself: Finance app › Profile › This phone › *Outage alerts* → *Accept this phone* → sign in → 是我的. A test rings at once; tap it and press 收到: `/status` shows both.

To stop it: `npx wrangler delete`. The portal notices nothing.

## What it costs

Nothing, on the free plan, by what was measured on 2027-01-01: a push costs about 0.5 ms of CPU — a run sends each phone three at the most — and the page as much (the limit is 10 ms a run), 1,440 runs a day (100,000 requests), and D1, were every minute the worst one, about 117,000 rows read a day (of 5,000,000; `/status` left open all day adds 470,000) and 36,000 written (of 100,000; `test/free-plan.test.ts`). The limits are the ACCOUNT's, shared with the Houzs ERP's Workers; if they are used up, Workers Paid is US$5 a month for the account.

## For Claude, every hour — proposed, not built

Wanted: a safe way for Claude to read the problems once an hour, and to change nothing.

**A (recommended) — `GET /feed`, behind Access with a service token.** A third Access application on `/feed`, policy *Service Auth*, for one token made for this alone; the Worker checks Access's token again and that it is that one. It answers JSON: when the watch last looked, how the three places stand, and the last seven days' problems with their evidence and causes — what the page shows, without the phones. Nothing under `/feed` writes, 收到 included. Claude's hourly task holds the token's two halves as environment secrets. One press at Cloudflare revokes it; it lasts a year. It also notices when the watch itself has gone quiet, which today nobody does.

**B — the watch opens a GitHub issue for each problem**, and Claude reads issues with the access it has. No new door here, but the watch then holds a key that writes to the repository, and a problem is told to GitHub.

**C — `wrangler d1 execute` from the office PC.** Nothing to build, but that login can also write, deploy and delete. Not for a task that runs by itself.
