---
paths:
  - "src/app/*/system-health/**"
  - "src/lib/system-health/**"
  - "src/app/api/member-queue/**"
  - "src/app/api/push-flush/**"
  - "src/app/api/report-sync/**"
  - "src/app/api/lead-sync/**"
  - "src/app/api/lead-follow-up/**"
  - "src/app/api/conts/orders-sync/**"
  - "vercel.json"
  - "src/instrumentation.ts"
  - "src/lib/page-time*"
  - "src/lib/page-view*"
  - "src/lib/use-page-crash*"
  - "src/app/**/error.tsx"
  - "watch/src/system-health.ts"
  - "watch/src/jobs.ts"
  - "watch/src/faults.ts"
  - "watch/test/system-health*"
  - "watch/test/connections*"
  - "supabase/migrations/*system_health*"
---

# Every tab — System Health, the page inside Venture that reads the watch

`/system-health`, Principal's view › Setting. The watch itself: `watch.md`. How the page is given its key: `watch/README.md` › For the portal. Read both before changing either half.

**ONE PAGE READS THE WATCH (2027-01-02 — the user, of the way it was to be read: "可以，开始写"; the brief: "只有一个 `server-only` 文件、只有 System Health 页面用、只读 `/feed`、3 秒 timeout、不 throw").** Until then no server code of the portal's asked the watch anything. This is the one door (`door.ts`: its address, and the key to it, read there and nowhere else), and it is narrow:
- **`src/lib/system-health/watch.ts` is the only file that asks**, and the page the only one that imports it (`src/lib/watch/apart.test.ts`). One GET of `/feed`, three seconds with its whole answer, no second try, no redirect followed, nothing kept. It never throws: no key, a key refused, no answer are answers, each with its own words on the page.
- **Who the page opens to is asked first**, then the watch: nobody else ever has it asked. Never while viewing as a person.
- **The key is the portal's own** service token, not Claude's, so either is taken back alone. It opens `/feed`, which only reads, and `/feed/jobs` and `/feed/faults` (below); 收到 and the phones stay with the owner's sign-in. `WATCH_FEED_CLIENT_ID` and `WATCH_FEED_CLIENT_SECRET` are on Vercel alone: never in a log, an error, or a name with NEXT_PUBLIC.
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

**THE JOBS SAY THAT THEY RAN (2027-01-02, PR B — the user, shown the plan: "开始").** Each cron of vercel.json tells the watch, once it has run, how each of its steps went. What the watch makes of it: `watch.md`.
- **The job comes first.** `check-in.ts` waits for a step and hands on what it answers or throws; it says so in the route's `finally`, two seconds at the most with a second try in them where the way there broke (an hourly job is late once one report is lost), and nothing of it is thrown or asked of the database. A job's order, its answer and its status are what they were: nobody reads them, but they are not this file's to change.
- **A new cron, or a new step of one, gets its line in `job-list.ts`** — a name, whom it touches, and what it does in Chinese for the prompt — and its `run.step('…', …)`. `job-list.test.ts` holds the list to vercel.json and to each route. A key is not renamed: what the watch kept under the old one would be left without a name.
- **Wrong is what throws, what answers with an `error` as the database does, or what `bad` calls so.** Some steps gave up without a word (they answered 0, null, or an empty list): those take a last argument, `wrong`, and call it as they do. Their answers did not change.
- **A step the job never came to was not done** (`not-reached`, what each begins as): with its key gone the hourly job did nothing at all, every hour, and was "well". Only `say(…, 'skipped')` says that there was nothing to do, and that says nothing of the step: it neither ends a problem nor makes one. So what reads what is due and what sends it are two steps (`outbox` and `send`, `follow-ups` and `follow-ups-sent`): a run with nobody due proves the first and not the second.
- **One Page, one phone, one file that is refused is that one's trouble**: it would be refused at every run, and be a problem for ever. Meta's steps are wrong when it answered for none of them; where things are refused one by one and tried again, when three and more were and none went; of the follow-ups, when Meta took none of three and more. A new sheet with nobody in it yet is how things are; one whose headings nobody knows is not read. What one connection does is PR C's.
- **What is tried once** (`once` in the list) is a problem at the first run that got nothing through, with where to put it right by hand (`byHand`). Where the job broke off before it, nothing was tried: the step before it says so. A customer's file is given up after six tries, so one that our own side refuses is told.
- **A run that is overdue is not well by its last** (*Overdue*), though it is a problem only once `late`: after a long outage that is an hour and a half.
- **A code leaves the portal, never a word** (`codeOf`): an error's words carry customers' names and numbers, and would end in a prompt. They are in Vercel's log.
- **No report is said as that**, never as *not running*: the watch may be what was not reached. That it does not run is *Possibly*. And each code's words are true whatever lay behind it (`MEANS`): *Meta did not answer* stood over an answer of 401, and over a database that had refused.
- **A voice note's words (2027-01-02):** `voices` of `/api/lead-sync` (`leads/lead-view.md` › A VOICE NOTE IN WORDS) is wrong when ElevenLabs takes none of them — its key (`key-refused`), its credits (`no-credit`), itself (`down`) — when the database refuses, or when nothing that is still to be deleted there can be (`not-deleted`). A voice nobody can read is that one's trouble; the limit reached is none: Settings › Voice notes says it.
- **More than three of one job's steps failing is one card**, the job's, with every step in its prompt.
- The words, and the prompt, are the page's own (`job-words.ts`): the watch knows keys alone. The prompt warns that some jobs send to real customers and staff: Claude asks before it runs one by hand.

**THE CONNECTIONS (2027-01-02, PR C — the user, shown the plan, to both of its questions "can": the phone rings where customers' messages cannot come in, and the portal switches a Page on again by itself where Meta switched it off).** Once an hour, beside the hourly job (`connections.ts`, called by `/api/member-queue` alone), everything Venture is connected to is asked whether it still is. To the watch it is one more job, `connections`, whose steps are the connections. What they are, when one is wrong and every word of it: `connection-list.ts`.
- **A key is a kind, and Meta's id where there are many** (`lead-page-…`, `lead-ig-…`, `lead-wa-…`, `crm-page-…`, `crm-form-…`, `crm-wa-…`; `from-messenger`, `from-whatsapp`, `orders-houzs`, `orders-2990`, `erp-lists`, `pos`). Lead View's are its Settings' (`lead_pages`, but for a paused one), the CRM's `crm-source.ts`'s: what is connected there is looked at within the hour, with no code. Their names go with the report, for only the database has them. Where the list cannot be read nothing is said: a Page left out is one that was taken off.
- **What is switched off in the CRM (Channels › Connections: `crm_channels`, where no row is on) is not looked at, not rung for, and never switched on again.** A Page's chats and its forms are two switches there, and two connections here. On 2 January 2027 Dream Crafter's Page is off altogether and of The Conts' only the forms are on: the first draft took no row for off, lost the forms' field, and would have put Dream Crafter back on.
- **Wrong is only what the other side says outright, twice** (fifteen seconds apart: one slip of Meta's rings a phone at night; what only the second answer says is not sure yet), and then it is told at once: Meta's 190, 3, 10, 200–299 and 100 with 33 (`refusal`), 368 and 131031 (held for breaking its rules), a number WhatsApp calls off, a delivery refused here and not taken since. No answer, a busy one, a code nobody here knows: that hour nothing is known of it, the page says *Not known*, and what was wrong stays so. A new code of Meta's goes into `refusal` only with Meta's own words for it.
- **Meta stops handing a Page over once Venture has not answered it for an hour, and never begins again by itself** (its page on Messenger webhooks). Lead View fetches the chats it misses every five minutes; the CRM fetches nothing, and nobody would have known. So where our app (`META_APP_ID`) is not on the Page's list, or is there without the field that brings it (`messages`; the forms, `leadgen`), it is put there again, with what each webhook reads and whatever the list still had. It counts as put right (`mended`) once the list has it, not by Meta's yes. That is the one thing this changes anywhere (`apart.test.ts`). History says it, and Claude's hourly reading; no phone rings. Twice in a day it does not stay so, and is a card.
- **A message turned away at our own door shows in nothing Meta says of a Page** (another app secret, a release that breaks the webhook): so what comes in from Messenger and from WhatsApp at all is looked at too (`crm_channel_events`, but for what was refused).
- **Silence is wrong only where it was measured** (`quiet`: Messenger 6 hours, WhatsApp 16, Houzs orders 24, 2990's 36, the POS 2): more than the longest before. Over Chinese New Year a card of it may come, and says that it may be a holiday. A list nobody changed this week is *Not known*. **A long stop of ours makes its own silence** (Meta hands nothing over after an hour of it), so the watch counts from when Venture was back: the report says how many hours count, and it knows the stops.
- **The phone is told where customers and we cannot reach each other, and of nothing else** (`ringOf`): not of a Lead View Page Meta switched off, whose chats are fetched all the same, nor of a number that may not send. Of silence, Messenger's alone, and after twelve hours: in two months it was never five. A key Meta does not take rings too: then nobody can answer, and forms cannot be read.
- **What is wrong does one of four things, and each has its sentence** (`affects`: `off`, nothing comes in by itself; `shut`, we cannot use it at all; `mute`, nothing goes out; `blind`, nothing today). One sentence for all was untrue of most.
- **A good key may still lack a permission**: without `leads_retrieval` a form comes as a number nobody can open (30 October 2026), and the Page said that all was well. So Meta's own list of what the key may do is asked, and a list of apps it refuses to show is told as that (`unseen`), not passed over.
- **One picture of a driver's that is none is refused for good**, and is no fault of the feed: `LISTS` has whole lists alone, where the next makes good for the last.
- **What the jobs look after already** (The Conts, the sheets, ads, ElevenLabs, phones: `BY_JOBS`) has its row in *Connections*; its card stays the job's.
- **Left out, with the user's yes:** counting the orders against Houzs ERP (December 2026 was compared by number, and none was missing); a record of every call to the outside, which would slow every page to show what this shows; the AI's key, until the AI Agent answers customers.
- A new way in or out that is nobody's job and no kind here gets its kind.

**THE DATABASE'S LOAD (2027-01-02, PR D — the user, told the plan of D and E: "may proceed to the end").** What the watch keeps of it each minute (`watch.md` › HOW HARD THE DATABASE WORKS) is on the page too (`load-words.ts`): *Database load* under Status, a warning under Problems while it is too much, with the watch's own prompt, and what was under History. A watch that has stopped looking does not say that it goes on.

**THE PAGES: WHICH IS SLOW (PR D).** As people wait for it, and not as a server counts it.
- **Each opening writes how long it took** (`lib/page-time.ts`, called by `PortalFrame` and the Revenue app's `useVisits`): from the press — of a window's first page, from its address being asked for — until no `RouteSkeleton` is left and a frame is drawn. It goes into the row of `access_log` each opening writes anyway (`metadata` `{ ms, first }`), written a moment later than before: no row more, no question more. Measured against a real browser on 2 January: 1,859 ms was written as 1,859.
- **Only what somebody waited for says a time.** A hidden tab, a page left within three seconds, the page a sign-in goes on to (forty seconds of typing were its "first page"), an address that changed without a press: the row alone. Left after three seconds and still not there, it took as long as that at the least.
- **Once an hour, beside the hourly job** (`pages.ts`, called by `/api/member-queue` alone), the last day's rows are counted and told to the watch as one more job, `pages`, whose steps are the pages by their pattern (`page-tabs.ts` › `routeOf`; the Revenue app is one page), each with what was measured in a few words (`notes`). No address and nobody's name.
- **Slow** (`page-list.ts`): more than half of a page's last twenty openings of the day over three seconds from a press, or six for the first page of a window, which brings the whole app; of at least ten, and at two counts in a row. By its last twenty, so that a repair shows the same day. Opened too seldom to say, it stays as it was. **All of them slow at once is one card**, *Every page*, and no page's own.
- Not measured: HR's, Finance's and Lead View's phone apps, and customers' pages, which write no visits; what a page fetches by itself once it stands (the CRM's chats).

**WHAT BREAKS (PR D).** Fourteen error pages wrote to the browser's own console, where nobody looks.
- **On the server: `src/instrumentation.ts` › `onRequestError`** is handed by Next whatever a page, a route or an action could not finish, and `faults.ts` tells it to the watch there and then (`/feed/faults`), customers' pages and the webhooks among them: the pattern, which of the three, the error's own name or code, the number the page shows (`digest`) and the commit. Never the address, a header, or a word of the error. The database is not asked: it may be what broke. What of it is a problem: `watch.md` › WHAT BREAKS.
- **Next loads that file as the server starts, and what breaks there keeps every page from opening**: it imports nothing but a type, and the rest when something has broken.
- **An action throws to tell whoever pressed that they may not, or what is missing** (1,116 places): a plain `Error`, `P0001`, `42501` or `PT409` from one is no fault. A `TypeError`, a time-out, a question the database did not take is (`FAULT`); and where the portal throws on the database's words in a plain `Error`, which of them they are (`WORDS`), and not the words.
- **In the browser: each `error.tsx` calls `usePageCrash`**, or hands on one that does (`use-page-crash.test.tsx`): a row in `access_log` beside the openings (`crash`, and what the error is called), counted by the same hourly look; three in a day, and it is a problem at once. What broke on the server comes with its number and was told there. `ChunkLoadError` is a window older than the version, and no fault of the page.
- What only a page's first picture broke on (`server-rendering`) is not told: the browser makes it again, and says so if it breaks there too.
- One server says thirty an hour and no more.

**Left out, and said to the user:** every request counted by itself (Vercel's log drain is paid by the GB; Supabase's logs need a token that reads far more than that), and the database's CPU, memory and disk, which its own page shows.

**THREE TABS, AND NO FOURTH (the user: "3 个 tab，不是 10 个").** **Problems**: only what is to be fixed, the most urgent first — where, since when, why, whom it touches, what to do, *Copy prompt*. **Status**: each part as it is now. **History**: what stopped, how long and why, and the new versions. The portal's own jobs are on all three since PR B: what nothing is heard of or keeps failing, each one's last run and next, what failed before; the connections since PR C. The database's load, the pages and what broke since PR D. What later PRs find (backups, dates) goes into these three, and is kept by the watch, never in Venture's database: each time the watch is to keep something more, a short plan goes to the user first.
- English, as all of the portal; the prompt stays Chinese (it is the user's to paste). So every cause and step of the watch is written twice, side by side (`watch/src/cause.ts`, `text` and `en`): a new one needs both. A guess begins small, after *Possibly*.
- **What is not known is said**: how a stop was repaired is *Not recorded*; the count is *since 2 Jan 2027*, the watch's first day; December's six are not in it.
- On a phone the Principal's own view is the Finance app, which has no such page: there the watch's own `/status` has the same of the outages, and nothing of the jobs.

**WHO SEES IT: WHOEVER HAS FULL ACCESS (2027-01-02 — the user: first "先只开给我", mig `20270103020000`, in no template; then, the same night, "有 access full access 的人全部开", mig `20270103030000`).** `system_health` (Admin; View alone; its key scope none, so no row policy opens by it) is in both full-access templates, Ultimate full access and Full access · no view switching, and a default of the Principal's kind, so principal@, which is shared, has it too. Anybody else by a tick on their own card or their title's template: People › Permissions › Principal view › System Health.

**Changing the watch's answer:** the watch is deployed first, then the portal. The page leaves behind what it does not know, and takes an answer with a part missing for none (but for `jobs`, `troubles`, `load` and `faults`: a watch put back to before them still says how Venture is). `watch/test/system-health.sample.json` is one answer, and both halves' tests hold to it: it is made again when the answer changes, never by hand to please one side.

Tests: `src/lib/system-health/{reading,watch,words,job-list,job-words,check-in,connections,connection-words,load-words,pages,page-words,faults,fault-words}.test.ts`, `src/lib/{page-time,page-view,use-page-crash}.test.*` (`watch` and `check-in` against a real server that hangs, refuses and sends the key elsewhere; `connections` against a Meta and a database that answer as they please), each cron's `route.test.ts`, `system-health/page.test.tsx`, `_components/SystemHealthView.test.tsx`, `src/lib/watch/apart.test.ts`, `watch/test/{system-health,feed,jobs,connections,pages,faults}.test.ts`, `tests/member-sql/validate-system-health-permission.mjs`.
