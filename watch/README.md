# The watch outside Venture

A Cloudflare Worker. Every minute it asks the portal, Supabase Auth and the database whether they answer; when one stops it rings the owner's phone by Web Push, and keeps the record at `/status`. It repairs nothing. The decisions and the reasons: `.claude/rules/portal-wide/watch.md`.

```
src/      index (fetch + cron) · minute (ask → record → send) · load (how hard the database works) · jobs (/feed/jobs) · faults (/feed/faults) · check · state · problem · cause · words · push · phone (/phone/*) · access · page (/status) · feed (/feed, for Claude) · system-health (/feed, for the portal) · store
migrations/   its own D1
test/     npm run check = types + tests inside workerd + the bundle (nothing is deployed)
```

## Live since 2027-01-02

**No merge deploys it.** After one that touches `watch/`, from main: `cd watch && npm ci && npm run check && npx wrangler deploy` (with a new file in `migrations/`, `npx wrangler d1 migrations apply venture-watch --remote` first).

**To hear a real alarm**, with Venture untouched: `npx wrangler deploy --var PORTAL_URL:https://venture-watch-rehearsal.invalid`; once it has rung, `npx wrangler deploy`, and three good minutes later 恢复了. Done on 2027-01-02 on the owner's Android: the ring within a minute of the deploy. Then take it off the record, or the hourly reading reports it: that problem's `sends`, `notices`, `incident_places` and `incidents`, in that order.

How it was put up, and how to do it again. Every step changes something outside this repository: the owner says yes first. In this order — the watch rings at once for whatever is not there.

1. **The database**: migration `20270101171500_health_ping.sql` on production. Check: `GET /rest/v1/rpc/health_ping` with the publishable key answers a time.
2. **The portal**: merge. Check: `https://erp.houzsventure.com/api/health/live` answers `{ ok, build, at }`.
3. **Cloudflare** — `cd watch && npm ci && npx wrangler login` (the account that holds the `houzsventure.com` zone).
   - Cron Triggers: the free plan allows 5 for the whole account. This one, where the 2990s' and Carres's Workers live too, already had 11: it is on Workers Paid.
   - `npx wrangler d1 create venture-watch --location apac`; its id into `wrangler.jsonc` as `database_id`. Then `npx wrangler d1 migrations apply venture-watch --remote`.
4. **Access** (Zero Trust, free for 50 people; the team is `houzsventure`). Set through Cloudflare's API with a token that could do *Zero Trust: Edit* and nothing else; opened that way it asked for no card. By the dashboard:
   - Login method: One-time PIN (Integrations › Identity providers). The new organisation had none at all.
   - Application 1 (Access controls › Applications, *Self-hosted*): `watch.houzsventure.com`, no path; policy *Allow*, the owner's email alone; session 1 month. Under Destinations › *Public path overrides*: `/phone/*` — what the phone's app says; the Worker checks it. (`/phone` alone covers nothing below it.)
   - Application 2: `watch.houzsventure.com`, path `feed`; policy *Service Auth*, the service tokens made for it (Access controls › Service credentials): For Claude and For the portal, below.
   - Not set: `/phone/*` is open to the internet, so worth the zone's rate-limiting rule (Security › WAF; a free zone has one: path starts with `/phone`, by IP, over 10 seconds). On Workers Paid a flood there stops nothing, but is paid for: US$0.30 a million requests, past the account's ten million a month.
5. **The secrets** — names here, values never in a file:

   | Name | What it is |
   |---|---|
   | `WATCH_VAPID_PUBLIC_KEY`, `WATCH_VAPID_PRIVATE_KEY` | the watch's own push identity: `npm run keys` makes and sets both, and prints the public half alone |
   | `SUPABASE_ANON_KEY` | the publishable key every browser already holds. Never the service role's: the Worker refuses to send it |
   | `ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
   | `ACCESS_AUD` | Application 1's AUD tag (Edit › Additional settings) |
   | `OWNER_EMAIL` | the one email `/status` opens for |
   | `FEED_AUD`, `FEED_CLIENT_ID` | Application 2's AUD tag, and the Client ID of Claude's service token — never the Client Secret, which only the reader holds. Not set: `/feed` is shut, and nothing else |
   | `FEED_PORTAL_CLIENT_ID` | the Client ID of the portal's service token. Not set: the portal's System Health says its key is refused, and nothing else changes |
   | `WATCH_LOAD_KEY` | opens `health_load()` and nothing else: `npm run load-key` makes and sets it, and prints its SHA-256 alone. Not set: how hard the database works is not asked, and nothing else changes |

   `npx wrangler secret put <NAME>` for each but the first two.
6. **Deploy**: `npx wrangler deploy`. A new cron can take 15 minutes to start (it took nine). Check, signed out: `/status` leads to Access, never to the page; `/phone/hello` answers the Worker's own 403, not Access's page.
7. **The phone**: on Vercel (Production) `NEXT_PUBLIC_WATCH_URL=https://watch.houzsventure.com` and `NEXT_PUBLIC_WATCH_PUSH_KEY=<the public half>`, and a redeploy. Then, on the phone itself: Finance app › Profile › This phone › *Outage alerts* → *Accept this phone* → sign in → 是我的. A test rings at once; tap it and press 收到: `/status` shows both.

To stop it: `npx wrangler delete`. The portal notices nothing.

## How hard the database works

Six numbers a minute, and a ring when it is too much for five (`.claude/rules/portal-wide/watch.md` › HOW HARD THE DATABASE WORKS). To switch it on, each step after the owner's yes:

1. `npx wrangler deployments status` and `npx wrangler secret list`: what runs now, to go back to, and which secrets must still be there afterwards.
2. `npx wrangler d1 migrations apply venture-watch --remote` (`0002_load.sql`: two tables more, none changed).
3. `npm run load-key`. Its SHA-256 goes into `health_load()` in place of the noughts, in the migration, which is then run on production. Until then the function is shut to everybody.
4. Merge, then from main: `npm ci && npm run check && npx wrangler deploy`.

Check: two minutes later `/status` has a line *资料库：连接 … / 90*. To switch it off: `npx wrangler secret delete WATCH_LOAD_KEY`.

## What it costs

Nothing more than the account already pays (Workers Paid, US$5 a month: ten million requests, thirty million ms of CPU, 50 million rows written). The watch takes about 44,000 requests a month and a million rows; were the rest used up by the other Workers, about one US dollar.

It would fit the free plan too, and is held to that (`test/free-plan.test.ts`), measured on 2027-01-01: a push costs about 0.5 ms of CPU — a run sends each phone three at the most — and the page as much (the limit is 10 ms a run), 1,440 runs a day (100,000 requests), and D1, were every minute the worst one, about 117,000 rows read a day (of 5,000,000; `/status` left open all day adds 470,000) and 36,000 written (of 100,000). The jobs' reports, 1,464 a day, write a row each; were every one the worst there is, 60,000 a day, and 85,000 read (2027-01-02).

## For Claude, every hour — `GET /feed`

The owner's choice of three (2027-01-01): an address that can only be read, with a key of its own that is taken back with one press. The others were a GitHub issue for each problem (the watch would hold a key that writes to the repository) and `wrangler d1 execute` (a login that can also delete).

- **What it says** (`feed.ts`): when the watch last looked — `quiet`: it has stopped, and knows nothing of Venture —, how the three places stand, how many phones can be rung, and every problem open or closed within the week: its evidence, its causes (`sure`, or a guess), where to look and where to press. No phone, no key, no customer.
- **Who may** (`access.ts` › `readerOf`): one service token, asked for by Access and by the Worker both. It opens `/feed` and nothing else, not `/status` and not 收到; the owner's sign-in does not open `/feed`.
- **It changes nothing**: a GET alone, and it writes no row.
- **To take it back**: delete the token `venture-watch-feed` (Access controls › Service credentials). It lasts until 2028-01-02; then a new one, and its Client ID into `FEED_CLIENT_ID`.
- **Who reads it**: the cloud scheduled task *Venture 看守 · 每小时* (claude.ai/code/routines; Sonnet, four minutes past each hour, no connectors, no tool that writes a file). Nothing new: one line. A problem of the last hour, one still open, a watch that has stopped looking, no phone to ring, a job of Venture's that is newly wrong, or a key no longer taken: it looks for the cause in this repository, writes it in Chinese in its own session, and sends a word to the Claude app on the owner's phone. It changes nothing.
- **How the key is sent**: in one header, `Authorization`, whose value is `{"cf-access-client-id":"…","cf-access-client-secret":"…"}` (Application 2's `read_service_tokens_from_header`), because that is what a cloud environment's *Network secret* adds by itself, outside the session (*Default Cloud Environment* › Network secrets; website `watch.houzsventure.com`, no prefix): a run only asks for the address and never holds the key. Cloudflare's own two headers, `CF-Access-Client-Id` and `CF-Access-Client-Secret`, open it as well.
- **A new key**: Access › `service_tokens/{id}/rotate` gives the same token a new secret, so nothing else changes; then the network secret is deleted and added again.

## For the portal — System Health reads `GET /feed` too

The portal's page System Health (`/system-health`, `.claude/rules/portal-wide/system-health.md`) asks the same address each time somebody opens it, with a service token of its own, and is told more (`system-health.ts`): the last fifty problems and the new versions of two weeks, the causes and the steps in English, and the prompt. Claude's answer is as it was, without the prompt.

To connect it — the owner does each of these, in this order. Until the last one the page says *Not connected to the watch yet*, and nothing else is different.

1. **The token**: Zero Trust › Access controls › Service credentials › Service Tokens › *Create Service Token*, named `venture-portal-system-health`, for a year › *Generate token*. Its Client Secret is shown this once.
2. **Let it in**: Access controls › Applications › *Venture watch feed* › *Policies* › *The hourly reading* (the list under Access controls › Policies does not have it: it was made for this application alone) › in *Include*, *Service Token*, the new one beside `venture-watch-feed`: either of them opens it. *Save* on that page, the policy's own; the one under the application's settings may take `read_service_tokens_from_header` with it, which the dashboard does not show.
3. **Tell the watch which one it is**: Workers & Pages › venture-watch › Settings › Variables and Secrets › *Add*, a *Secret* named `FEED_PORTAL_CLIENT_ID` — the Client **ID**, never the Secret › *Deploy* (or `npx wrangler secret put FEED_PORTAL_CLIENT_ID`). The watch itself is deployed first (above), or it knows nothing of this name.
4. **Give it to the portal**: on Vercel, Production, both of type *Secret*: `WATCH_FEED_CLIENT_ID` and `WATCH_FEED_CLIENT_SECRET`. Then a redeploy, or the next merge. `NEXT_PUBLIC_WATCH_URL` is there already.

Check: System Health says *Up* and when. *The watch refused this page's key* is step 2 or 3; *Not connected* is step 4.

- **To take it back**: delete `venture-portal-system-health`. The page says that its key was refused; Claude reads on, and the watch rings all the same. The jobs run as before, and the watch hears no more of them.
- **What the portal sends**: Cloudflare's own two headers, `CF-Access-Client-Id` and `CF-Access-Client-Secret`, from its server alone.
- **The jobs say that they ran** (2027-01-02): each of the portal's six crons sends `POST /feed/jobs` with the same key once it has run: its steps, each `ok`, `skipped` (nothing to do) or an error's code, and which of them try each thing once (`src/jobs.ts`; `.claude/rules/portal-wide/watch.md` › THE JOBS SAY THAT THEY RAN). Access lets it through as it stands: what lies under `/feed` is Application 2's. To put it up, after the owner's yes: `npx wrangler d1 migrations apply venture-watch --remote` (`0003_jobs.sql`: two tables more, none changed), the deploy, then the portal's merge. Check: within ten minutes System Health › Status › *Jobs* has five of the six, and the last after the full hour. To take it out: `npx wrangler rollback`, and the portal notices nothing.
- **What Venture is connected to** (2027-01-02) comes the same way, as one more job an hour, with the names of our Pages and numbers in it, and of some that the phone is to ring (`.claude/rules/portal-wide/watch.md` › WHAT VENTURE IS CONNECTED TO). To put it up, after the owner's yes: `npx wrangler d1 migrations apply venture-watch --remote` (`0004_connections.sql`: five columns and an index more, nothing changed), the deploy, then the portal's merge, in that order: an older watch takes what was put right by itself for a failure. Check: after the next full hour System Health › Status › *Connections* says *Connected* of each. To take it out: revert the portal's half; the watch's may stay.
- **Which pages are slow, and what breaks** (2027-01-02): the first as one more job an hour, `pages`, with a few words of each step; the second as it happens, `POST /feed/faults` with the same key (`src/faults.ts`; `.claude/rules/portal-wide/watch.md` › WHAT BREAKS). To put it up, after the owner's yes: `npx wrangler d1 migrations apply venture-watch --remote` (`0005_faults.sql`: one table and its index more, nothing changed), the deploy, then the portal's merge. Check: after the next full hour System Health › Status › *Pages* has *Every page* and the slowest. To take it out: revert the portal's half; the watch's may stay.
- **When the answer changes**: deploy the watch first, then the portal. The page leaves alone what it does not know, and takes an answer with a part missing for none (`src/lib/system-health/reading.ts`; both halves' tests hold to `test/system-health.sample.json`).
