---
paths:
  - "watch/**"
  - "public/watch-sw.js"
  - "src/app/api/health/**"
  - "src/lib/watch/**"
  - "src/components/pwa/watch-phone*"
  - "src/components/fin-app/WatchRow*"
  - "supabase/migrations/*health_ping*"
---

# Every tab — the watch outside Venture

A Cloudflare Worker with a D1 of its own, in `watch/`. Read this before changing it, the address and the function it asks (`/api/health/live`, `health_ping()`), or the phone's half (`public/watch-sw.js`, `components/pwa/watch-phone.ts`). How it is put up, and what each secret is: `watch/README.md`.

**THE WATCH STANDS OUTSIDE (2027-01-01 — the user: "Venture 或它的资料库一停，我的手机马上收到通知。看守要放在 Venture 外面（Cloudflare），Venture 停了它还在跑。它只提醒和留记录，不是备用系统"; after 8, 12 and 27 December, when the database stood still and the user heard it from people).** It is the one thing in this repository that is not the portal (CLAUDE.md › Do not create separate apps): what stands inside Venture goes down with it.
- **Every minute it asks three places, once each, five seconds, no second try** (`places.ts`): the portal (`GET /api/health/live`), Supabase Auth (`/auth/v1/health`), the database (`health_ping()` through PostgREST, a GET). Each answers for itself alone: `/api/health/live` reads no database and no cookie, `health_ping()` no table. A read added to either has the watch blame the wrong place.
- **Two missed answers in a row: down. Three good ones: back.** (`state.ts`.) A 200 that says something else is a miss, and so is a redirect.
- **The same thing is said once.** What stops within ten minutes of a problem's start belongs to it — a database's machine takes the sign-in with it. One ring when it stops; one more if nobody pressed 收到 within fifteen minutes — one, not one every fifteen; one when it is back. `UNIQUE (incident_id, kind)` is what holds it, and a phone whose push service took a notice is not sent it again; one that refused is tried each minute for an hour.
- **It keeps times, HTTP statuses and error codes, and no word of any answer** (`check.ts` › `codeOf`): an error's words carry the database's — and would end up in a prompt pasted into a terminal. No customer, no name, no email; a phone is *iPhone* or *Android*.
- **What it may never hold:** the service role's key. `isServiceKey` refuses to send one put in by mistake; `test/config.test.ts` refuses the name in its source, and a key of any kind.

**THE PHONE SIGNS UP WITH THE WATCH ITSELF, IN THE SAME APP (2027-01-01 — the user: "不用 Telegram。用 Web Push 直接送到我的手机，只送我一个人 … 停机时不可以回头读 Venture … 先证实这样做得到").** What was asked — a copy of the subscription the phone already has — cannot be: a subscription answers to one key, and Google refused ours sent with another (403, tried 2027-01-01). Handing the watch the portal's `VAPID_PRIVATE_KEY` would have done it, but that key also opens `push_outbox_take` — customers' names and messages — so it stays on Vercel.
- **A second service worker, `public/watch-sw.js`, at the scope `/outage-alerts/`**, with the watch's own key: same app, nothing more to install (ONE APP, `pwa.md`), and `sw.js` knows nothing of it. Proved with a real Chrome and Google's push service, sent from Cloudflare's runtime with `src/lib/push/webpush.ts` itself. For an iPhone it is read from WebKit's source only (subscriptions are kept per scope, each with its key) — the page's 测试 button is how the owner proves it.
- **A push must always show something**: an iPhone counts silent ones against the whole app, and would take the portal's own notifications away too. So nothing that can fail stands before `showNotification`, and the notice's two pictures are written into the file: Chrome shows nothing until they have answered, and Venture does not.
- **A tap opens `/outage-alerts/?n=…`, a page the worker draws on the phone**, so it opens with Venture down and needs no sign-in: 收到, 看详情 (`/status`), 回 Venture. Android also has 收到 on the notice; an iPhone draws no buttons.
- **Only the owner's phones.** The switch (Finance app › Profile › This phone › *Outage alerts*, drawn for whoever may switch views) only makes a phone WAIT, with four digits both screens show; it is sent nothing until accepted on `/status`, behind Access. `/phone/hello`, `/phone/off` and `/phone/seen` stand outside Access and can do no more than that: a place in the queue, a phone's own address under the phone's own key, and 收到 with the token that came inside the encrypted notice.
- **A changed address is known at the next open of the app** (`PwaRegister`, 4 s after the page, only on a phone that carries the mark): same phone, same key, new address. A new phone is switched on and accepted again; the old one goes as its push service says it is gone, or by 移除.
- **`getRegistration('/outage-alerts/')` answers with the PORTAL's worker where the alerts' is not there** — whatever lets go of a registration asks for its scope first (`watch-phone.ts` › `registered`), or switching the alerts off would take the portal's notifications with them.

**THE PORTAL RUNS THE SAME WITHOUT IT (2027-01-01 — "监控坏了，portal 要照常跑"):** no Server Action, no table, no cookie and no page of the portal's waits on the watch; only the owner's phone speaks to it, and every failure stays there. With `NEXT_PUBLIC_WATCH_URL` / `NEXT_PUBLIC_WATCH_PUSH_KEY` unset nothing of it is drawn. `src/lib/watch/apart.test.ts` names the four files that know of it, and holds `watch/` out of the portal's TypeScript, tests and build.

**THE PAGE, `/status` (2027-01-01):** Cloudflare Access stands before the whole address but `/phone`, and the Worker checks Access's token again by itself — with Access off, or at the wrong path, every page is still shut (`access.ts`; not set up is a 503).
- Each problem: where, since when, the evidence, the cause, where to press, and *Copy prompt*. **可能是 stands before every cause the answers did not say themselves** (`cause.ts` › `sure`). The causes know what has happened here: both of Supabase's places silent is 12 December's machine; the database alone, 8 December's held connections.
- It fetches nothing from anywhere, and says 看守自己停了 — never 都正常 — when it has not looked for three minutes.
- **`Referrer-Policy: same-origin`, never `no-referrer`**: under that a browser sends the page's own forms as `Origin: null`, and every button answers 403. Only a real browser showed it.
- Chinese, in few words: the owner is its one reader.

**FOR CLAUDE, EVERY HOUR — PROPOSED, NOT BUILT (2027-01-01; the user asked for the plan first):** `watch/README.md` › For Claude.

**Known, left:**
- Nobody watches the watch. `/status` says when it last looked; the hourly reading above would say it aloud.
- All three places silent at once may be the watch's own network, and the notice says so first.
- `watch.houzsventure.com` is on Venture's own domain: were that to go, the phone still rings (the push never touches it), but `/status` and 收到 cannot be reached.

Tests: `watch/test/` (in Cloudflare's runtime, a real D1, each push opened as the phone would; `npm run check --prefix watch`, CI's `watch` job); `lib/pwa/watch-worker.test.ts`, `components/pwa/{watch-phone,PwaRegister}.test.*`, `fin-app/WatchRow.test.tsx`, `lib/watch/apart.test.ts`, `api/health/live/route.test.ts`, `tests/member-sql/validate-health-ping.mjs`.
