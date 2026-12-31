# Venture Portal → Lead Gen OS: 2990's orders (2026-12-24)

Lead Gen OS is Marketing's dashboard of the ads behind each showroom (its own product, its own database). It asked for
what 2990's Home sold, so the products that sell can stand beside the ads that ran. The portal already keeps that for the
report's 2990 Sales screen (`report_erp_orders`, mig `20261214100000`); this hands the same orders to one more reader.

**The fourth machine system, and the only one that READS.** The three before it push data in. This one is asked, answers,
and writes nothing: no table, no log row, no function call.

| | |
|---|---|
| Reader | Lead Gen OS's server, once a day (and when somebody opens a page whose orders are a day old) |
| Address | `GET https://<portal-host>/api/leadgen/v1/orders?from=YYYY-MM-DD` (`src/app/api/leadgen/v1/orders/route.ts`, `src/lib/leadgen-feed/orders.ts`) |
| `from` | the first order day to answer. None: 45 days back. At most 400 days back, as the report reads |
| Key | `x-sync-secret` (`Authorization: Bearer` is taken too). Made inside Lead Gen OS's database Vault and never shown; the portal keeps its SHA-256, in `LEADGEN_FEED_KEY_SHA256`. Compared in constant time; an unset or malformed hash answers 503 |
| Service role | for one thing: reading `report_erp_orders` (company 2), and `erp_products` / `erp_product_models` for the names of their lines |
| Answer | `{ ok, service: "venture-portal", feed: "leadgen-orders", version: 1, from, lastAt, catalogue, orders: [{ id, day, venue, state, by, total, lines }] }` |
| A line | `g` item group · `c` item code · `n` name · `q` quantity · `a` amount (RM) · `f` / `fl` fabric · `sh` seat height · `up` upgrades · `k` category · `m` model · `mod` module · `sz` size: what `report_erp_read` hands the report |
| Left out | an order that is `DRAFT`, `CANCELLED` or `DELETED`, as in the report's figures |

**What never travels.** A customer's name, phone and address were never in `report_erp_orders` (the ERP strips them before
it sends, the receiver strips them again), and a line is rebuilt here from the named fields above, so a remark somebody
typed cannot ride along. No cost, no margin, no commission: the copy holds none.

`catalogue: false` means the product names could not be read; the orders are still whole, their lines without `k`, `m`,
`mod`, `sz`.

Answers: 200 the orders · 401 wrong key · 422 a `from` that is not a day or is too far back, with the reason · 500 a
database fault · 503 no key set. Each read is one line in the server's log (`[leadgen] orders read`), with the first day
and the number of orders.

**A new key:** make one in Lead Gen OS's Vault (`select feed_key_make('<name>')` answers with the hash alone), then change
`LEADGEN_FEED_KEY_SHA256`. Never through a chat or a file.

**Not here, and each needs its own decision:** who the customer is (gender, age, race), and anything that would tie an
order to the enquiry it came from (a fingerprint of the phone number).

# Venture Portal → Lead Gen OS: the CRM's leads of IR and DC (2026-12-27)

Lead Gen OS also draws the funnel of IR (The Conts) and DC (Dream Crafter): the ads that ran, the leads they brought,
the appointments, the visits and the sales. Neither keeps a sheet: every enquiry is in the portal's CRM, where the
salespeople answer it. So the same reader, with the same key, is handed the CRM's leads — counted as the CRM's own screens
count them — and, for the people a member looks at on its Lead Stage, their names and numbers, read at that moment and kept
nowhere.

**Still a machine that only READS.** Two routes beside the orders one. Nothing is written by either: no table, no log row.
The service role reads the CRM's customers, their appointments, the sides and times of their messages (never the words),
their journey, the ads' names, a salesperson's name, and The Conts ERP's orders through `conts_sales_rows`, the function
the CRM's own sales figures are read from.

## 1. The leads

| | |
|---|---|
| Reader | Lead Gen OS's server: every few minutes while somebody has a page of IR or DC open (what changed since its last look), and once a day (the whole of the last weeks) |
| Address | `GET https://<portal-host>/api/leadgen/v1/leads?crm=IR\|DC[&since=YYYY-MM-DD][&changed_since=<moment>][&cursor=…]` (`src/app/api/leadgen/v1/leads/route.ts`, `src/lib/leadgen-feed/leads.ts`, `leads-read.ts`) |
| `crm` | `IR` — The Conts — or `DC` — Dream Crafter: the number or Page a customer wrote to says which (`crm-source.ts`) |
| `since` | a day, the office's. Alone: every lead that came in from that day on, and every older one that changed since — given to somebody, a status, an appointment booked, moved, cancelled or marked, an order linked or changed by the ERP, a first reply — or has a visit due from that day on |
| `changed_since` | a moment with its zone (`2026-12-27T08:00:00Z`): only the leads that changed after it, as above. The caller hands back the `as_of` of its last answer. With `since` too: came in since the day, or changed since the moment. With neither: `since` 45 days back |
| `cursor` | the `next_cursor` of the page before. A page is at most 200 leads, oldest first, and may be empty while `next_cursor` is not |
| Key | the orders route's own: `x-sync-secret`, of which the portal keeps the SHA-256 (`lib/leadgen-feed/key.ts`) |
| How often | 30 calls a minute for each CRM, counted by each instance of the server; past it 429 with `Retry-After` (`lib/leadgen-feed/limit.ts`) |
| Answer | `{ ok, service: "venture-portal", feed: "leadgen-leads", version: 1, crm, as_of, since, changed_since, first_day, next_cursor, left_out: { same_person, hidden_ad }, leads: […], unlinked_orders: [{ day, count, total }] \| null }` |
| A lead | `id` (`c_` + the CRM's own id: the same person, the same id) · `day` it came in · `channel` whatsapp, messenger, form (a Facebook Instant Form) or other · `ad_id` Meta's, or null · `ad_name` as the CRM keeps it, or null · `by` who has it now · `team` · `replied_day` · `status` new, follow_up, appointment, won, lost · `appts: [{ booked_day, visit_day, showed, booked_at, visit_at }]` · `won_day` · `lost_reason` · `orders: [{ id, day, total }]` · `form_lead: { id, at } \| null` · `open` |

**Counted as the CRM counts** — by the CRM's own functions, so a rule changed there is changed here (`leads.ts` names each):
a person who wrote on two channels is one lead, so the "no ad" chat of somebody who is an ad's lead already is not handed
over (`left_out.same_person`); nor are the customers of an ad hidden from Ads Performance (`left_out.hidden_ad`). A day is
the office's. A reply is the customer writing after our first template, else after our first own message: an auto-reply
is no answer. A cancelled appointment is not listed; `showed` is true (Showed up), false (No show) or null (not marked).
`won_day` is the day the journey says they were won, else the day of the visit they were won at. A sale is an order of The
Conts ERP that the ERP did not stop, at its total, on the day it was signed; `orders` are the ones linked to the lead's chat.

**`form_lead`** (2026-12-30): of a lead that filled in a Facebook Instant Form, Meta's own number for it (`lead_form.leadId`) and the
moment it was filled in — `null` for every chat. It names nobody: it is the number Meta gave us, and what Meta asks for when it is
told how far a lead got (Conversions API for CRM). `booked_at` and `visit_at` are the moments behind an appointment's two days, for
the same reader. The form's answers are still never read. The portal itself sends nothing to Meta.

**`as_of`** is half a minute before the read began: what was written while it ran is handed over again at the next look,
never lost. A lead may come twice; one that changed does not go missing.

**`unlinked_orders`**: the brand's orders that count and are linked to no chat, a line a day — from `since` on, or every
day when no `since` was sent. Given whole, to replace what the reader holds from that day on: on a first page, when `since`
was sent or an order or a link moved since `changed_since`. Otherwise `null`: nothing about them moved.

**What never travels by this route.** A customer's name, phone, address, what they or we wrote, what a salesperson typed
(notes, a requirement, a budget, the words under Lost › Other), a lead form's answers: the columns asked for name none of
them, and a lead is rebuilt from named fields (`leadRow`, `feedLeads`). The names and numbers the route does read — every
customer's, when one of the leads came from no ad, to tell one person from two — go to that one comparison and nowhere else.

**What the feed cannot say.** That a lead is gone: one deleted in the CRM, one whose ad was hidden since, or one found to
be somebody's second chat simply stops coming. In an answer to `since` alone, a lead the reader holds from that day on and
the answer does not carry is gone. A visit un-marked back to "not yet", an ad renamed and an order HR set to Not counted
leave no trace the route can ask for by time: they reach the reader with the lead's next change, or with the daily read
(its visits due from `since` on are always sent).

Answers: 200 the leads · 401 wrong key · 422 a `crm`, `since`, `changed_since` or `cursor` it cannot read, with the reason ·
429 asked too often · 500 a database fault · 503 no key set. Each read is one line in the server's log
(`[leadgen] leads read`): the CRM, what was asked for, how many leads.

## 2. Who they are

| | |
|---|---|
| Reader | Lead Gen OS's server, at the moment a member who may see them opens Lead Stage. Kept nowhere there: not in its database, not in a log |
| Address | `POST https://<portal-host>/api/leadgen/v1/leads/people` with `{ "crm": "IR", "ids": ["c_…", …] }` — at most 200 ids (`src/app/api/leadgen/v1/leads/people/route.ts`). A POST so that the ids travel in the body, never in an address a log keeps; it reads, and writes nothing |
| Key, how often | as the leads route |
| Answer | `{ ok, service, feed: "leadgen-people", version: 1, crm, people: { "c_…": { name, phone } } }` — for the ids that are that CRM's customers; the others are simply not there |

**The one route of the feed that carries a name or a phone**: each as the CRM shows them (a customer with no name by their
number). The server's log says that it was asked, for which CRM and for how many ids (`[leadgen] people read`) — never for
whom. The portal keeps no list of what was asked.

Answers: 200 · 401 wrong key · 422 a body it cannot read, another `crm`, an id the leads route never gave, more than 200 ·
429 asked too often · 500 a database fault · 503 no key set.

**Not here, and each needs its own decision:** a chat's words, a customer's answers to a form, their address or what they
want, and anything about a customer of Fair or Lead View.
