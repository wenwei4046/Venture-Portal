---
paths:
  - "src/app/*/system-health/**"
  - "src/lib/system-health/**"
  - "watch/src/system-health.ts"
  - "watch/test/system-health*"
  - "supabase/migrations/*system_health*"
---

# Every tab — System Health, the page inside Venture that reads the watch

`/system-health`, Principal's view › Setting. The watch itself: `watch.md`. How the page is given its key: `watch/README.md` › For the portal. Read both before changing either half.

**ONE PAGE READS THE WATCH (2027-01-02 — the user, of the way it was to be read: "可以，开始写"; the brief: "只有一个 `server-only` 文件、只有 System Health 页面用、只读 `/feed`、3 秒 timeout、不 throw").** Until then no server code of the portal's asked the watch anything. This is the one door, and it is narrow:
- **`src/lib/system-health/watch.ts` is the only file that asks**, and the page the only one that imports it (`src/lib/watch/apart.test.ts`). One GET of `/feed`, three seconds with its whole answer, no second try, no redirect followed, nothing kept. It never throws: no key, a key refused, no answer are answers, each with its own words on the page.
- **Who the page opens to is asked first**, then the watch: nobody else ever has it asked. Never while viewing as a person.
- **The key is the portal's own** service token, not Claude's, so either is taken back alone. It opens `/feed`, which only reads; 收到 and the phones stay with the owner's sign-in. `WATCH_FEED_CLIENT_ID` and `WATCH_FEED_CLIENT_SECRET` are on Vercel alone: never in a log, an error, or a name with NEXT_PUBLIC.
- **Claude's hourly answer stays as it was.** The prompt is in the portal's alone: it says to open a worktree and a PR, and a reader that runs by itself every hour might.

**NO OLD GREEN (the user: "不可以显示旧的绿色").**
- **Green is a look of the watch's, no more than three minutes old.** The page asks nothing by itself ("页面不可以自己一直轮询 Venture"), so its green goes by itself: then it is *Unknown*, *Last known 14:03*, and every time on it says its day. *Check again* asks anew.
- **Its age is the oldest of three** (`useOld`): since the watch looked, since this browser first drew the reading, and that again by a clock nobody can set. The router keeps a page that was left before its answer came, and drew it hours later as new; a computer's clock may be behind, or be set back. One that is minutes fast says *Unknown*: set the clock.
- An answer said more than three minutes ago is a copy somebody kept on the way, and one that does not know all three places, from a watch that looks, is half an answer: either counts as none (`readSaid`).
- Without an answer nothing says *Nothing to fix*. *Last answer 14:03* is when the watch last answered this browser: the portal keeps no record of it, and so cannot say when it stopped.

**IT SAYS NO MORE THAN THE WATCH KNOWS (2027-01-02, an independent read of it the night it went live).**
- **Whom it touches is *Not known* where the watch's own check may be all that fails** (`cause.ts` › `maybeWell`: its key, a firewall, a version without the address it asks, all three silent at once): *Everybody. No page works* had stood beside *People may still get in*. A new cause of that kind is marked so.
- **Once the watch has stopped looking, an outage is told to its last look**: *Database was down at the last check*, and no minute after that is counted (`knownTo`).
- **The prompt says as of when** (`words.ts` › `stood`): it may be pasted hours later, so what was down is to be asked again first.

**IT WEIGHS NOTHING ON THE DATABASE ("不可以加重资料库").** The page reads no table and asks for the caller as every page does, no more; its three tabs are one reading; it does not poll; its link is never fetched ahead — not on the screen, not under the pointer, not while idle (`lib/nav-warm.ts` › `prefetchOf`, in every menu that lists it).

**THREE TABS, AND NO FOURTH (the user: "3 个 tab，不是 10 个").** **Problems**: only what is to be fixed, the most urgent first — where, since when, why, whom it touches, what to do, *Copy prompt*. **Status**: each part as it is now. **History**: what stopped, how long and why, and the new versions. What later PRs find (the jobs, the feeds, the database, backups) goes into these three, and is kept by the watch, never in Venture's database: each time the watch is to keep something more, a short plan goes to the user first.
- English, as all of the portal; the prompt stays Chinese (it is the user's to paste). So every cause and step of the watch is written twice, side by side (`watch/src/cause.ts`, `text` and `en`): a new one needs both. A guess begins small, after *Possibly*.
- **What is not known is said**: how a stop was repaired is *Not recorded*; the count is *since 2 Jan 2027*, the watch's first day; December's six are not in it.
- On a phone the Principal's own view is the Finance app, which has no such page: there the watch's own `/status` has the same.

**WHO SEES IT: WHOEVER HAS FULL ACCESS (2027-01-02 — the user: first "先只开给我", mig `20270103020000`, in no template; then, the same night, "有 access full access 的人全部开", mig `20270103030000`).** `system_health` (Admin; View alone; its key scope none, so no row policy opens by it) is in both full-access templates, Ultimate full access and Full access · no view switching, and a default of the Principal's kind, so principal@, which is shared, has it too. Anybody else by a tick on their own card or their title's template: People › Permissions › Principal view › System Health.

**Changing the watch's answer:** the watch is deployed first, then the portal. The page leaves behind what it does not know, and takes an answer with a part missing for none. `watch/test/system-health.sample.json` is one answer, and both halves' tests hold to it: it is made again when the answer changes, never by hand to please one side.

Tests: `src/lib/system-health/{reading,watch,words}.test.ts` (the second against a real server that hangs, refuses and sends the key elsewhere), `system-health/page.test.tsx`, `_components/SystemHealthView.test.tsx`, `src/lib/watch/apart.test.ts`, `watch/test/{system-health,feed}.test.ts`, `tests/member-sql/validate-system-health-permission.mjs`.
