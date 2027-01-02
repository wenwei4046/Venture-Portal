# ERP → Venture Portal live sales-order feed — the contract

**For:** the Houzs ERP team (repo `Houzs-Century/Houzs-ERP`).
**Owner:** Principal. **Portal side:** built 2026-09-05, receiver live at
`POST /api/erp/v1/sales-orders`.
**Status labels** follow the ERP repo's working agreement: **PROVEN** = run and
observed here, **LIKELY** = consistent with what was read, **UNKNOWN** = not
established yet.

---

## 1. What this is

The Venture Portal pays Revenue Department commission from the ERP's sales
orders. Today that is a monthly xlsx export imported by hand. From now on the
**ERP pushes every changed sales order to the portal within seconds of it being
saved**, and the portal keeps the same tables the import fills — so compute →
apply → payroll are unchanged, just fed continuously.

The shape is the one the ERP already runs for the 2990 → Houzs mirror
(`docs/2990-live-sync/00_DESIGN.md` in the ERP repo): a same-transaction outbox
trigger, a pg_cron + pg_net drain every ~10 s, a receiver that answers 2xx for
every delivery it decides not to apply so the drainer never wedges, and an
hourly reconcile that re-queues anything never delivered. Zero loss
(一个不漏), idempotent, retry-to-ack — the portal side was built to exactly
those rules, and the ERP side is the same SQL pointed at a different receiver.

```
scm.mfg_sales_orders / _items / _payments
        │  AFTER trigger, same transaction, exception-safe
        ▼
scm.venture_portal_outbox            (01_scm_venture_portal_outbox.sql)
        │  pg_cron every 10 s → scm.drain_vp_outbox()
        │  builds the snapshot, net.http_post, marks 'sent'
        ▼
POST https://<portal>/api/erp/v1/sales-orders      x-sync-secret: <secret>
        │  200 {status: applied | duplicate | stale | held | skipped}
        ▼
scm.confirm_vp_outbox()  every 15 s: 2xx → done, else → pending (retry)
scm.reconcile_vp_outbox() hourly: anything never 'done' is re-queued
```

Latency budget: trigger (0 ms) + drain interval (≤ 10 s) + portal write
(**PROVEN** ~250 ms per order on the dev server, 17 requests in 4.2 s including
a cold compile). The Comm Cal page shows "LAST EVENT 12 S AGO" and ticks.

---

## 2. Endpoint

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/sales-orders` |
| Health | `GET https://<portal-host>/api/erp/v1/health` → `{ ok: true, service: "venture-portal", feed: "sales-orders", version: 1, time }` |
| Auth | `x-sync-secret: <shared secret>` — the same header the ERP's own mirror receivers use. `Authorization: Bearer <secret>` is accepted too. Compared in constant time. |
| Secret | ≥ 32 characters. **Generated on the ERP's Venture Portal Feed page and pasted on the portal** (Revenue › Fair › Commission Calculation › *Houzs ERP link*, 2026-09-13), where it is kept in Supabase Vault and read by the receiver through service-role-only functions (mig `20260916100000_erp_feed_key`). `ERP_SYNC_SECRET` on Vercel is accepted as well while it is set. Never in either repository. |
| Body | JSON, one delivery (§3), or `{ "orders": [ …up to 200… ] }` for a backfill tool. |
| Size | Vercel accepts up to 100 MB; a sales order is a few KB. |

`<portal-host>` is the production portal domain (the Vercel project pinned to
`sin1`, same region as the ERP's Supabase in `ap-southeast-1`).

### Responses — read this before writing the drain

The drainer keys on HTTP status exactly as the 2990 one does: **non-2xx keeps
the outbox row pending and retries it forever.** So:

| Status | Meaning | Outbox should |
|---|---|---|
| **200** | Delivered. The body says what the portal did (§4): `outcome` is the one word (`applied` / `duplicate` / `stale` / `held` / `skipped`; `mixed` for a backfill batch whose documents ended differently — 2026-09-13, so the ERP's `portal_outcome` column can carry it), `results[]` has it per document. A `duplicate`, `stale`, `held` or `skipped` outcome is **still a successful delivery** — the portal chose not to apply it and recorded why. | mark **done** |
| 401 | Wrong or missing secret. | stays pending; a human fixes the config |
| 422 | Unreadable delivery (`docNo` missing, `header.so_date` not a date, `items` not an array). Body names the document and the reason. Logged on the portal as `rejected`. | stays pending; a human fixes the payload — it will not fix itself |
| 503 | Portal has no `ERP_SYNC_SECRET` configured yet. | stays pending (retry) |
| 500 | Portal-side failure while writing. Logged as `error`. | stays pending (retry) — the RPC is atomic, nothing half-written |
| 400 | Not JSON. | stays pending; fix the sender |

**PROVEN** (2026-09-05, dev server): every row above except 500 and 503 was
exercised and answered as stated.

---

## 3. The delivery — the ERP's own rows, verbatim

One document per POST, exactly what `drain_so_outbox` already builds for 2990,
with three small additions marked **(add)**:

```jsonc
{
  "docNo": "HC-SO-013403",
  "snapshotAt": "2026-09-05T10:12:33.123456+00:00",   // (add) now() when the payload was built
  "deleted": false,                                    // true when the SO row no longer exists
  "header":   { /* one row of scm.mfg_sales_orders_with_payment_totals, minus PII (below) */ },
  "items":    [ /* scm.mfg_sales_order_items rows for the doc, verbatim */ ],
  "payments": [ /* scm.mfg_sales_order_payments rows for the doc, verbatim,  */
                /* plus (add 2026-11-07) "collected_by_name": scm.staff.name of collected_by, null when none */ ],
  "salesperson": { "id": "<scm.staff.id>", "name": "Lucas Tan",     // (add) the person behind
                   "staff_code": "EMP-0012", "user_id": 12,          //       header.salesperson_id
                   "active": true },                                 // (add 2026-11-07) scm.staff.active
  "fair": { "projectId": 2212, "venue": "PENANG WATERFRONT CONVENTION CENTRE",   // (add 2026-09-27)
            "organizer": "MLE", "startDate": "2026-09-25", "endDate": "2026-09-27", //  the event the
            "status": "confirmed", "brand": "ZANOTTI", "match": "PICKED",         //  salesperson picked;
            "fairDate": "2026-09-25", "code": "…", "name": "…", "eventType": "exhibition" }, // null when none
  "vpBrand": "AKEMI"   // (add 2026-09-27) the brand the salesperson picked when the products name none; null when not asked / skipped
}
```

or, for a deleted document: `{ "docNo": "HC-SO-013403", "deleted": true, "snapshotAt": "…" }`.

**Header from the VIEW, not the base table (add).** `scm.mfg_sales_orders_with_payment_totals`
carries `paid_total_sen` and `balance_sen_live` (local_total − Σ payments) and
the hold marker columns; the portal's deposit gate reads `balance_sen_live`
first and falls back to `balance_sen`.

**Strip before sending (add):** `phone, email, address1..4, ship_to_address,
bill_to_address, install_to_address, emergency_contact_name,
emergency_contact_phone, emergency_contact_relationship,
customer_po_image_b64, signature_b64, note, remark2, remark3, remark4`. None
of it is a commission input; the two `_b64` columns are whole images. The
portal strips the same list again on arrival (`src/lib/erp-sync/contract.ts`)
so nothing depends on the ERP remembering — but the bytes should not travel.

Money stays in **sen**; the portal converts. Statuses stay in the ERP's
spelling (`IN_PRODUCTION`, `READY_TO_SHIP`, …); the portal normalises.

### What the portal reads from it (**PROVEN** against fixtures, `contract.test.ts`)

| Portal field | From | Note |
|---|---|---|
| order number | `docNo` | the identity; one live row per document |
| order date | `header.so_date` | the day the document was OPENED IN THE BACK OFFICE. **It is not the day of the sale and, since 2026-09-20, it no longer decides the month** — see §10 |
| status | `header.status` | see §4 for which earn commission |
| hold | `header.on_hold` | the mig-0324 marker; a held order earns nothing while held |
| salesperson identity | `salesperson.id` ?? `header.salesperson_id` | matched to a portal staff row once, remembered (`comm_agent_aliases.erp_salesperson_id`) |
| salesperson name | `salesperson.name` ?? `header.agent` | display, and the fallback match on spelling |
| customer | `header.debtor_name`, `header.debtor_code` | |
| branch | `header.sales_location` | the WAREHOUSE the goods ship from (KL / PG / SRW). Stored as `location`; descriptive only |
| **venue** | `header.venue` | **the fair itself** — "SUNWAY PYRAMID CONVENTION CENTRE", "MIDVALLEY SOUTHKEY JB". Free text the ERP types (`venue_id` is present but never populated). Its own column since 2026-09-16, with sales grouped by it on the month page |
| brand | `fair.brand`, then `header.branding`, then `vpBrand` | matched to `comm_brands` by code, name or sub-brand (`sub_brands` — HAPPI SLEEP is Akemi's, mig `20261031200000`), case-insensitive: the brand of the booth the bill was opened at (not a cancelled one — since 2026-11-14, mig `20261114123500`, ahead of the rest); else the ERP's Branding when it names a brand; else the brand the salesperson picked (§3.5); else from the lines' `branding`; else Item Code prefixes; else none (warning). `erp_sync_order_brand`, mig `20260927080000` |
| sales value | `header.local_total_sen` / 100 | the list's "Amount" (`subtotal_sen` as fallback) |
| balance | `header.balance_sen_live` / 100 (else `balance_sen`) | what the deposit gate measures |
| created at | `header.created_at` | orders the 1st / 2nd / 3rd bill of the day |
| company | `header.company_id` | stored; Houzs = 1 |
| lines | `items[]` where `cancelled = false`, by `line_no` | `item_group`, `item_code`, `description`, `description2`, `qty`, `unit_price_sen`, `total_sen`, `branding` |
| **line build** | `items[].variants` (since 2026-09-24) | ALLOWLISTED to `fabricCode`, `seatHeight`, `legHeight`, `divanHeight`, `gap`, `totalHeight`, `size`, `specials` (strings) and stored on the line's `raw.variants` — what the cost rule reads a sofa's seat height and a bed frame's options from before it ever parses `description2` (§9.4). The ERP's `variants` also carries money (`extraAddonAmountRM`) and free text; neither is kept, and the ERP's own builder now sends only the allowlist |
| line cost | `items[].line_cost_sen` / 100 | stored on `raw.cost` only. **Since 2026-09-24 it decides no margin** — every line is priced from the Product List (§9) |
| **sofa special orders** | `items[].custom_specials` (kept on the ORDER's `raw.items` since 2026-10-26) | `[{ description, surchargeSen }]` — a preset add-on at the ERP's price, *Custom / other*'s extra charge. **Not read since 2026-10-27:** a bill's sofa specials are the line's `variants.specials` at Maintenance's price — once per sofa, or once per compartment when Maintenance charges it by quantity (`catalogue_apply_sofa_charges`, mig `20261027020300`; the user: "只照 Maintenance"). For one day (mig `20261026173700`) they were charged the `surchargeSen` — RM 0 on every sofa bill. Nothing the ERP needs to change |
| **fair** | `fair` (since 2026-09-27) | the event the salesperson picked — see §3.4. Pinned to the bill; its venue, organiser and days are the fair's everywhere on the portal |
| **brand pick** | `vpBrand` (since 2026-09-27) | the brand the salesperson said the bill is for when its products name none — see §3.5. Stored on `raw.vpBrand` |

### 3.5 The brand — what the salesperson picked (2026-09-27)

A bill's margin ladder is its brand, and the ERP's `branding` is worked out from
the products — so a bill of bed frames or accessories alone arrives as
`BEDFRAME` / `SERVICE` / `NONE` / nothing. Those are never sold on their own
(user 2026-09-27): a bed frame or a pillow is a SECOND bill at a brand's fair,
and it follows that fair's brand. The fair picker (§3.4) names the brand when it
matched a booth; it does not when the bill is keyed after the fair closed
(`UNMATCHED`), at a hall with several booths (`AMBIGUOUS`), or before the picker
existed.

So when NOTHING on the bill names a brand — not its `branding`, not one of its
lines (user 2026-09-27) — the ERP's order form asks which brand the bill is for,
after the save that makes it a live order (a create, a draft confirmed), and the
salesperson may skip it. The choices are the brands this portal has a margin
ladder for — the ERP's `scm.sync_config` `vp.brands`, seeded
`AKEMI,DUNLOPILLO,ERGOTEX,ZANOTTI` (user: "just follow VP"; a new ladder here is
a one-row UPDATE there) — cut to the company's `project_brands`, the picked
booth's brand first. The answer lives in its own column
(`scm.mfg_sales_orders.vp_brand`) and travels as a top-level `vpBrand`; the
ERP's `branding` is never changed by it.

| Value | Means |
|---|---|
| a `project_brands` name (`AKEMI`, `DUNLOPILLO`, …) | the bill is that brand's — matched to `comm_brands` like Branding (`DUNLOPILLO` → `DUNLOP`, `HAPPI SLEEP` → `AKEMI`) |
| `null` / absent | not asked (the products name a brand), or skipped |

Anything but a string is no pick — never a reason to refuse the sale. The
bill's brand, in order: the fair's brand — the booth it was opened at → Branding
when it names a brand → `vpBrand` → a brand picked on the portal (Sales orders ›
right-click › *Brand for the margin*, only on a bill nothing else names a brand
for; `sales_order_brand_picks`, kept through every re-send) → the lines
(`erp_sync_order_brand`; another ERP company's order is that company's brand
before all of them). The picks and the fair come BEFORE the lines on purpose: a
Dunlopillo pillow sold at an Ergotex fair is an Ergotex bill. **Since 2026-11-14
the booth comes first of all** (mig `20261114123500`; the user: "你应该是可以
capture 得到每一张销售单都是在什么 brand 的 booth 开单的，所以你就可以跟着那个
brand 的 margin 去计算" — "全跟 booth"): an Akemi mattress opened at the ZANOTTI
booth is a Zanotti bill — its margin ladder, its brand's cost ratio and the brand
every page shows. A line keeps its product's brand. Nothing changes on the ERP side.


### 3.4 The fair — what the salesperson picked (2026-09-27)

Since 2026-09-13 the ERP's sales-order form makes the salesperson PICK the event
a bill was written at — a place plus an organiser plus its days, offered from
the ERP's own project list (`backend/src/scm/lib/fair-options.ts` there) — and
stamps the order with the matching brand booth (`scm.mfg_sales_orders.project_id`
→ `public.projects`) and, from 2026-09-24, the day of the fair the sale was
(`fair_date`). From 2026-09-27 the pick is required to open an order.

`scm.vp_build_payloads` sends it as a top-level `fair` (ERP migration
`20260927T…_scm_vp_order_fair`), built from the project row, not the header —
the header comes from `mfg_sales_orders_with_payment_totals`, a view whose
column list was frozen before `project_id` existed:

| Key | From | Note |
|---|---|---|
| `projectId` | `projects.id` | one BRAND's booth. One event at one hall is several projects (MID VALLEY 11–13 Sep REX = 340, 341, 2250) |
| `venue` | `projects.venue` | a name from the ERP's venue master; the portal tidies spaces and folds it through `canonical_key` like any venue |
| `organizer` | `projects.organizer` | from the ERP's organiser register — a name the portal has not seen is ADDED to `comm_organisers` ("Named by the Houzs ERP"), never refused |
| `startDate`, `endDate` | `projects.start_date` / `end_date` | `YYYY-MM-DD`, inclusive; an open-ended project closes on its first day |
| `status` | `projects.status` | `cancelled` = the office withdrew from the booth: **no fair** |
| `match`, `fairDate` | `mfg_sales_orders.fair_match` / `fair_date` | stored on `raw.fair`; not yet read |
| `code`, `name`, `brand`, `eventType` | `projects` | descriptive; `name` becomes a new fair's note |

`fair` is `null` (or absent) when the order has no project. A `fair` the portal
cannot read — no project id, no venue, a date it cannot parse, an end before
its start — is treated as no pick: **never** a reason to refuse the order.

What the portal does with it (`erp_sync_fair`, mig `20260927010000`):

1. **Finds the fair**: the one already holding this project, else the event it is
   a booth of (same place, overlapping days, THE SAME ORGANISER — or a fair whose
   organiser nobody has named, or any when the booth names none; the exact window
   first), else a new `comm_venue_events` row (`source = 'erp'`, month = the
   start's month). Two organisers at one place on the same days are two fairs
   (2026-11-13, mig `20261114050000`: a mall's standing booth through another
   organiser's three-day fair at the same hall).
2. **The ERP wins**: an existing fair takes the ERP's days and its `source`
   becomes `erp`; it takes the ERP's organiser where it names none, or where the
   project is its only booth (the ERP corrected it). A project pinned to a fair of
   ANOTHER organiser that has other booths — or beside which its own organiser's
   fair already stands on its days — leaves that fair for its own organiser's.
   Nobody types a fair on the portal any more — Revenue › Venues was removed the
   same day.
3. **Pins it** to the bill (`fair_source = 'erp'`). The calendar never re-guesses
   an ERP pin, and a move into its fair's month is a CONFIRMED move. A later
   delivery without a fair un-pins it (the bill falls back to
   `venue_event_for_order`).
4. **The month does not move by itself.** A new document still lands in its
   `so_date` month; a re-sent one with a fair keeps its month. A bill whose fair
   counts in another month shows on the month page (*Bills of another month's
   fair*), where one click moves every confirmed one (`revenue_apply_fair_calendar`,
   refused for a month whose run has paid).

A project edited in the ERP (its days, organiser or status) re-queues the orders
that point at it (the same ERP migration), so the portal hears of it without
waiting for somebody to save a bill.

The old header-organiser path (`sales_orders_register_organiser`, which read
`raw.header.organiser` and seven spellings of it) is gone: the ERP never sent
the field, and the trigger's `ON CONFLICT` target had been dropped on
2026-09-20, so the first header to carry one would have failed its delivery.

**A venue-only edit is never forwarded (2026-09-20).** `trg_vp_outbox_so`
fires on `status, on_hold, so_date, branding, salesperson_id, agent,
debtor_name, debtor_code, sales_location, company_id` and the money columns.
`venue` is not in that list, so correcting the venue on an existing document
queues nothing and the portal keeps the old spelling forever. The value does
ride along on any other re-push, which is why this looks like it works. Add
`venue` (and `venue_id`) to the trigger's `UPDATE OF` list.

### The feed window — orders the portal will not keep

`erp_feed_settings.min_order_date` (Fair: **2026-08-01**) is the earliest order
date the portal stores. A delivery dated before it is answered **200
`skipped`** — "dated before the feed window" — and no month is created for it.
An order whose date is EDITED backwards out of the window is removed and
answered `applied` ("removed: re-dated before the feed window").

It exists because the ERP back-filled its whole history the first time the feed
was switched on (2,960 orders across 35 months, back to 2023-08) and kept
pushing edits to those documents afterwards. `vp.since` is meant to stop that on
the ERP's side; this is the portal's half, so a month deleted here stays
deleted whatever the ERP is configured to send. It is edited on the *Houzs ERP
link* card, beside the key.

Since 2026-11-21 the ERP sends an order dated before `vp.since` on its save, and the
receiver, still answering it `skipped`, keeps the bill as it was settled by hand the
first time it sees it (the lines keyed before the month the portal pays from) and asks
every later change in what earns as an upsell or a drop on the month still open —
`erp_sync_old_bill_change()`, mig `20261121100000`; the rule in
`.claude/rules/revenue/comm-cal.md` › AN OLD BILL CHANGED.

**An old bill topped up (2026-11-07).** One kind of order from before the
window does come in. The user, of ZNT4813 (Junie's bill of 10 Mar 2026, RM 800
of RM 6,000 paid; Junie gone; Shawn collected RM 3,200 on 2 Nov): a departed
salesperson's bill that was under its deposit when the portal started paying
earned nobody anything then, and earns whoever collects its top-up now. The
ERP sends an order dated before `vp.since` when its salesperson is no longer
active (`scm.staff.active`) and it has a payment dated on or after `vp.since`
(§5); the portal takes it in when `erp_sync_old_bill` finds the salesperson
LEFT (`salesperson.active` false), the payments dated before the month the
portal pays from (`comm_first_paid_month`) under Rules' deposit, and a payment
dated since that took it to the deposit — on that payment's collector
(`collected_by`, matched by ERP id; nobody the portal pays → nobody, for HR to
move), in the first month still open from that payment's. Anything else from
before the window is still `skipped`, its message saying why (*— its
salesperson still works here*). Comm Cal: §4.19 of
`docs/module-spec-revenue-commission.md`, `.claude/rules/revenue/comm-cal.md`.

### Another ERP company's orders — only the team's are kept (2026-11-12)

Since 2026-11-10 the feed carries every company of the ERP
(`scm.venture_portal_feed` = all), so 2990's Home's sales orders (ERP company
**2**, documents `2990-SO-…`) arrive beside Houzs Century's. The user: an
order of 2990s whose salesperson is on the Revenue team "就要出现在他们自己的
记录里。如果不是 revenue team 的人，就不需要 export 过来" — the rest "做的是
2990s 自己公司的 sales team".

A company is a brand of the portal's when a brand names it
(`comm_brands.erp_company_id`; 2990S ← 2). For such a company:

- **The brand is the company's.** `erp_sync_order_brand` answers the brand
  the delivery's `companyId` is before it reads `brand`, `brandPick`, the
  portal's pick or the booth — a Happi Sleep mattress on a 2990's Home document
  is a 2990s bill.
- **A NEW document is kept only when its salesperson is on the team in the
  month of the sale** (`erp_sync_outside_team`): `salespersonId` matched in
  `comm_agent_aliases` (else `salespersonName`, as the receiver matches), that
  person holding a place on one of the sub-department's schemes in the sale's
  month or directing the sub-department, and not resigned before the sale day
  (`fair.fairDate` when it is one of the fair's days, else `orderDate`).
  Anybody else's is answered **200 `skipped`** — *2990s order — NG PENG CHUEN
  is not on the Fair team* (or *— it names no salesperson*) — and nothing is
  written: no bill, no month, no fair, no payload kept. The ERP needs to do
  nothing; its outbox marks the delivery done.
- **A document the portal already holds is updated as any bill**, whoever the
  ERP names on it now.

A company no brand names, and a delivery that names no company, are kept as
every order always was. Somebody on the team HR has not matched yet has their
2990s orders skipped until they are matched; the ERP's next save of each (or a
back-fill) then brings it in. Comm Cal: `.claude/rules/revenue/comm-cal.md` ›
2990s.

**The report keeps a copy of every 2990 Home order (2026-12-13).** After the
ingest has answered, the receiver hands each delivery of company 2 to
`report_erp_keep`, whoever sold it: `report_erp_orders` holds the order, its
day, place, state, salesperson and lines — no customer name, phone or address,
no cost, no typed remark. Comm Cal is unchanged: no commission figure reads that
table, and an error there is logged and never fails the delivery. The report
(`/report` › 2990 Sales) reads it through `report_erp_read`. Orders delivered
before that day come in when the ERP sends them again: its migration
`20261224T0110_scm_vp_resend_2990_orders.sql` queues the 324 it had been answered
`skipped` for (counted 2026-12-24), behind its live rows.

---

## 4. What the portal does with a delivery

Every delivery becomes one row in the portal's `erp_sync_events` and one of:

| Outcome | When | Written? |
|---|---|---|
| `applied` | a new order, an update, or an order becoming excluded | yes — header upserted, lines replaced, day re-sequenced, batch counters refreshed |
| `duplicate` | same `snapshotAt` as the row already holds | no |
| `stale` | an older `snapshotAt` than the row already holds (out-of-order retry) | no |
| `held` | the month's commission run is **applied/locked**, the month is **closed to the feed** (`erp_feed_closed_months`, 2026-09-26 — a delivery that would write into OR out of it), or the month was **file-imported**. Since 2026-10-12 (mig `20261012200000`) a NEW document whose sale month is paid or closed is no longer held: it is `applied` in the first month still open from the month it was keyed in (message *created — keyed late: sold in September 2026, which is paid, so it counts in October 2026*); held only when no month up to the office's own is open | no — payload kept; HR replays after reopening the run or the month |
| `skipped` | a brand-new `DRAFT`; a delete for a document the portal never saw; an order dated before the feed window — unless it is an old bill topped up (§3, *An old bill topped up*, 2026-11-07), which is `applied` in the first month still open from its top-up's; a NEW document of another ERP company a brand names (2990's Home) whose salesperson is not on the team in the month of the sale (§3, *Another ERP company's orders*, 2026-11-12) | no |

**Commission rule, mirrored from the ERP** (`scm/shared/hr-commission.ts`,
`COMMISSION_EXCLUDED_STATUSES`): `CANCELLED`, `DRAFT`, the retired `ON_HOLD`
label and the `on_hold` marker earn nothing; **`CLOSED` still earns**; unknown
statuses earn. An excluded order stays in the portal with `cancelled = true` and
`erp_status` / `erp_on_hold` saying why, and comes back the moment the ERP
releases it. `deleted: true` excludes it as `DELETED`.

**Programme ownership (2026-09-11).** The endpoint resolves Fair on the portal and stamps its sub-department on every batch and delivery. One committed batch exists per sub-department and month. An IR import or applied run cannot replace, block or consume Fair sales. A Fair order released by a later month also protects its original month until that paying run is reopened.

**Ordering** is `snapshotAt`. The drain builds the payload at send time, so a
retry always carries the newest state; the guard exists for two in-flight
requests of one document crossing on the wire. Send it.

**The audit trail (2026-10-13).** Every `applied` or `held` delivery of a
document the portal holds is compared with what the portal knew of it before,
and when anything it reads changed — status, hold, amount, lines, salesperson,
customer, dates, venue, balance — the portal keeps a row of its own ERP audit
trail (`sales_order_erp_changes`, §12). The ERP keeps none for an order changed
before its processing date; nothing on the ERP's side changes for it. Send
every save, as now.

**PROVEN** on the live schema (rolled back) and again through the HTTP receiver
on 2026-09-05: new → duplicate → stale → update → match salesperson → second
order same day (sequence 2, brand from lines) → draft skipped → hold excluded
→ delete excluded → delete-unknown skipped; batch counters, aliases and the
event log all as stated.

---

## 5. The ERP side — three files, in the ERP's own conventions

`docs/erp-sync/houzs-erp-side/` in the portal repo holds the SQL, written for
`backend/src/db/migrations-pg/` (schema-qualified `scm.*`, no inner
`BEGIN/COMMIT`, `IF NOT EXISTS` throughout, and every internal `;` in a
PL/pgSQL body carrying the `-- $` line-comment the repo's splitter needs —
per migration 0066):

| File | What it adds | Depends on |
|---|---|---|
| `01_scm_venture_portal_outbox.sql` | `scm.venture_portal_outbox` + the three same-transaction triggers (header, items by `doc_no`, payments by `so_doc_no`). Additive; **enqueues only**, sends nothing. | — |
| `02_scm_venture_portal_drain.sql` | `scm.venture_portal_sync_config`, `scm.vp_build_payload(doc_no)`, `scm.drain_vp_outbox()`, `scm.confirm_vp_outbox()`, the two `cron.schedule` calls (10 s / 15 s). Sends nothing until the config rows exist. | **pg_net + pg_cron enabled** on the Houzs Supabase (`anogrigyjbduyzclzjgn`) — **UNKNOWN** whether they are today; the 2990 design says to check before committing (Dashboard → Database → Extensions) |
| `03_scm_venture_portal_reconcile.sql` | `scm.reconcile_vp_outbox()` hourly + a 30-day vacuum of delivered rows. | 02 |

Config rows (set once, out of band, never committed):

```sql
INSERT INTO scm.venture_portal_sync_config (k, v) VALUES
  ('vp.url',       'https://<portal-host>/api/erp/v1/sales-orders'),
  ('vp.secret',    '<the shared secret>'),
  ('vp.companies', '1'),            -- Houzs Century only; comma-separated ids
  ('vp.since',     '2026-08-01')    -- orders dated before this are never sent — but one whose
                                    -- salesperson has left and that has a payment dated on or
                                    -- after it is (2026-11-07, scm.vp_old_orders_wanted)
ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
```

`vp.companies` and `vp.since` bound the feed: 2990's orders (company 2) and
history older than the first commission month stay out unless widened.

### Rollout order

**As built (2026-09-13).** The ERP implemented this contract its own way — a
Worker cron drain rather than pg_cron + pg_net (its `docs/modules/venture-portal-feed.md`,
PR #3751) — and the three SQL files below are the original specification, kept
for the shape they describe. The steps that actually turn it on are now:

1. On the portal, nothing to deploy: the receiver is live.
2. ERP → Venture Portal Feed → Connection → **Generate API key** (the hand-off
   `docs/HANDOFF-2026-09-13-venture-portal-api-key-and-seconds.md` in the ERP
   repo); paste it on the portal's *Houzs ERP link* card. The receiver address
   the ERP needs is shown on that card.
3. ERP → **Test connection** → expect `200 {"ok":true,…}` → companies `1`,
   since `2026-08-01` → **Turn on** → **Queue anything not delivered** to
   backfill.
4. Portal → Comm Cal: match the salespeople the feed could not place.

The original plan, for the record:

1. **Portal:** set `ERP_SYNC_SECRET` on Vercel (Production) and redeploy. Until
   then the receiver answers 503 and nothing else changes.
2. **Prove the route from the ERP database**, before any trigger exists:
   ```sql
   SELECT net.http_get('https://<portal-host>/api/erp/v1/health',
                       headers := jsonb_build_object('x-sync-secret', '<secret>'));
   -- then a few seconds later:
   SELECT status_code, content FROM net._http_response ORDER BY id DESC LIMIT 1;
   -- expect 200 {"ok":true,"service":"venture-portal",...}
   ```
3. Apply **01** (rows start accumulating, harmlessly). Apply **02** + the config
   rows. Watch `SELECT status, count(*) FROM scm.venture_portal_outbox GROUP BY 1`
   and the portal's Comm Cal page ("ERP live feed" → Recent deliveries).
4. **Backfill** the months the portal should hold (one row per document; the
   drain dedupes and the receiver upserts, so this is safe to re-run):
   ```sql
   INSERT INTO scm.venture_portal_outbox (doc_no, op)
   SELECT so.doc_no, 'BACKFILL' FROM scm.mfg_sales_orders so
    WHERE so.company_id = 1 AND so.so_date >= DATE '2026-08-01'
      AND NOT EXISTS (SELECT 1 FROM scm.venture_portal_outbox o
                       WHERE o.doc_no = so.doc_no AND o.status IN ('pending','sent'));
   ```
   At 50 documents per 10-second drain that is ~5 documents/s; a month of
   ~700 orders drains in under three minutes. **UNTESTED** at that scale —
   watch the first run.
5. Apply **03**. From here the feed is self-healing.
6. On the portal, HR opens Revenue → Fair → Comm Cal and matches the
   salespeople the feed could not place (once each; remembered).

### Rotating the secret

Set the new value on Vercel first (the old one keeps working until the deploy
finishes), then `UPDATE scm.venture_portal_sync_config SET v = '<new>' WHERE k = 'vp.secret'`.
A window of 401s between the two only delays deliveries — the outbox retries.

---

## 6. Operating it

- **Is it live?** Comm Cal → "ERP live feed" → LAST EVENT … S AGO. On the ERP:
  `SELECT status, count(*), max(enqueued_at) FROM scm.venture_portal_outbox GROUP BY 1`.
  Pending that keeps growing while the portal answers 200 means the confirm
  job is not running; pending with `last_error = 'http 401'` means the secret.
- **A month's run is applied and the ERP keeps changing orders in it.** They
  arrive as `held` (visible on Comm Cal with a count per month). Reopen the run,
  press **Replay**, recompute — or, since 2026-09-26, leave the month paid:
  each held change to a paid or settled bill becomes a pending **drop** or
  **upsell** (`erp_sync_note_adjustment`, the commissionable difference from
  what was settled, one per document) that HR pays into the month they are
  working on from the month page's *Drops and upsells the ERP found*.
- **Months paid outside the portal.** `comm_cutovers` (Comm Cal › *The portal
  pays from*) makes every earlier month closed to the feed for good — its
  deliveries are `held` and its changes become drops/upsells as above. A re-send
  never moves a bill that lives in a paying month back into one of them.
- **A late key-in (2026-10-12).** A NEW document sold at a fair of a month
  already paid, or before the cutover, lands in the first month still open from
  the month it was keyed in — Comm Cal marks it *Late key-in · Sep 2026 fair* and
  pays it there; one already paid by hand on a claim form shows in *Double
  claims* and HR takes it out with *Don't count this bill*.
- **A month was file-imported before the feed existed.** Its deliveries are
  `held` too. Retire that import (supersede it) and replay, or leave the month
  as imported — the feed never overwrites a file month.
- **Someone imports a file for a live month.** The importer refuses.
- **Portal down for an hour.** The outbox keeps every row pending, the drain
  retries every 10 s, the reconcile re-queues anything missed; nothing is lost.
- **The ERP renames a column.** The portal reads a fixed list (§3) and answers
  200 for anything it can still read. A rename of `so_date`, `doc_no` or
  `status` would 422 — loudly, in `last_error`.

---

## 7. Keeping up with the ERP's catalogue

Two things drift between the ERP and the portal, and they drift for different
reasons. Both were measured on 2026-09-16 over the 509 orders / 2,720 lines the
portal then held.

### 7.1 Item groups — a small closed set the portal should LEARN, not type

`comm_item_groups` is typed by hand in Rules. The ERP's spellings have moved on:

| The ERP sends | Lines | Value | In Rules? |
|---|---:|---:|---|
| `MATTRESS` / `SOFA` / `BEDFRAME` / `DINING` | 1,268 | RM 3.09M | yes |
| `SERVICE` | 140 | **RM 51,124** | no |
| `ACCESSORY` | 1,161 | RM 1,359 | no — Rules has `ACC` |
| `FABRIC_ACCESSORY` | 88 | RM 490 | no |
| `OTHERS` | 4 | RM 0 | no — Rules has `OTHER` |

Rules also carries `ACC`, `OTHER` and `TRANS`, which the feed has never sent.
An unclassified group is treated as **not commissionable** and warns, so the
month cannot sync — but it also means a new ERP product line silently earns
nothing until somebody notices.

**Proposed.** Register groups from the feed, the way venues are registered now:

1. `comm_item_groups.commissionable` becomes **nullable** — a third state,
   *not yet decided*, distinct from *decided: does not earn*. Today the two are
   the same value and that is what makes silence dangerous.
2. `ingest_erp_sales_order` inserts any unseen `item_group` for the scheme with
   `commissionable = NULL` (ON CONFLICT DO NOTHING), exactly as it now does for
   `comm_venues`.
3. Rules → Item groups lists **every group the feed has ever sent**, with this
   month's line count and value beside it, undecided ones pinned to the top.
   The run keeps refusing to sync while any of them is undecided — but now the
   page says which, and what it is worth.

Nobody types a group name again, and a new ERP product line appears on the page
the day its first bill lands.

### 7.2 Line cost — the ERP is the source, the Product List is the exception

`items[].line_cost_sen` is always present, and often zero:

| | Lines | Value |
|---|---:|---:|
| Real cost (`> 0`) | 481 | RM 543,383 |
| **Priced but costed 0** | **510** | **RM 2,659,212** |
| Null | 0 | — |

So the gap is on the ERP's side: its own costing is not filled for most
mattresses and sofas. Per group, distinct item codes against the portal's
Product List fallback:

| Group | Distinct codes | In Product List | With a unit cost |
|---|---:|---:|---:|
| MATTRESS | 62 | 8 | 4 |
| SOFA | 74 | 3 | **0** |
| BEDFRAME | 53 | 1 | 1 |
| ACCESSORY | 31 | 31 | 30 |

> **SUPERSEDED — first by §9 v1 (2026-09-17), then by §9 v2 (2026-09-24).**
> The catalogue IS mirrored now (items only), and the precedence below — ERP
> line cost first — is gone: the user ruled that every margin is measured
> against the portal's own prices, keyed on the Product List, and that the
> ERP's costing decides none of them. Read §9 first; this section is kept for
> its measurements, which show why the ERP's own line cost could not be relied
> on in any case.

**Proposed.** Do not mirror the ERP's catalogue in `comm_products` — that was
tried (1,553 rows seeded) and the code systems do not line up. Instead:

- keep the existing precedence — **ERP line cost first, Product List second,
  nothing third** (already how `ingest_erp_sales_order` works);
- add a **Costing gaps** view: item codes the ERP priced but costed 0, grouped
  and sorted by value, with line counts. That turns "230 codes" into a work
  list of roughly 40 codes covering RM 2.66M, most of which belong back in the
  ERP;
- show the cost's PROVENANCE on the order-line drill-down (ERP / Product List /
  none), so a margin can be argued with;
- treat `comm_products` as an exception table: a row only for what the ERP
  genuinely cannot cost.

A bill with any uncosted commissionable line has **no** margin — the engine
refuses to judge it, and since 2026-09-16 so do the drill-downs. **MEASURED:**
only 21 of August's 319 bills (RM 100,382 of RM 2.0M) carry a complete cost.

---

## 8. Open points

| | Status |
|---|---|
| pg_net + pg_cron on the Houzs Supabase | **UNKNOWN** — check Extensions before applying 02 |
| Sub-minute pg_cron (`'10 seconds'`) | **LIKELY** — Supabase's pg_cron ≥ 1.5 supports it, and the 2990 design assumed it; fall back to `* * * * *` if refused |
| Which companies feed commission | **assumed** Houzs (1) only — `vp.companies` |
| Sub-department scoping | The existing endpoint always targets Fair. Batches, releases, held deliveries and run locks are scoped to Fair; IR uses a separate feed and may reuse document numbers. No ERP payload change is needed. |
| Salesperson self-service page in the portal | separate feature, not part of this contract |


---

## 9. The catalogue feed — ITEMS ONLY (v2, 2026-09-24)

> **v2 replaces v1 (2026-09-17).** v1 mirrored the SKU master and the combos
> WITH the ERP's money (`cost_price_sen`, the seat-height cost grid, both combo
> grids) and put the ERP's line cost first in the cost chain. No v1 delivery was
> ever sent. On 2026-09-24 the user ruled the other way:
>
> > 所有镜像功能只同步 item，不同步价钱与 costing。价钱由我这边填，Venture
> > Portal 里的 margin 统一由产品这边的价格来计算 costing 和 margin。ERP 这边
> > 只要加了新 item，那边就会自动同步新增；但改价钱不会同步，所有价格都在
> > Venture Portal 这边调。
>
> So the feed carries what EXISTS, never a price, and every margin in the portal
> is measured against the price typed on Revenue › Product List.

### 9.1 What travels

The ERP's Products page, as the portal's Product List mirrors it:

| section | ERP source | portal table | notes |
|---|---|---|---|
| `products` | `scm.mfg_products` | `erp_products` | every SKU of the company, inactive too (`status` travels) |
| `models` | `scm.product_models` | `erp_product_models` | the **Modular** tab: each model with its `allowed_options`, verbatim |
| `maintenance.pools` | `scm.maintenance_config_history` (scope `master`, latest effective) | `erp_maintenance_options` | Bedframe `divanHeights` / `totalHeights` / `gaps` / `legHeights`, Sofa `sofaSizes` / `sofaLegHeights` — values only |
| `specials` | `scm.special_addons` | `erp_maintenance_options` (`bedframe_specials` / `sofa_specials`) | one row per category it applies to |
| `fabrics` | `scm.fabric_trackings` | `erp_fabrics` | code, series, and the PRICE_1/2/3 tier it costs a sofa / bed frame at |
| `combos` | `scm.sofa_combo_pricing`, master rows (no customer, no supplier) | `erp_sofa_combos` | slots, tier, label and the seat heights it is offered at — the KEYS of its price grid, never the values. **Recorded, no longer read (2026-10-08):** the portal keeps its own combos (`catalogue_combos`, which adopted the live rows once); nothing on the ERP side needs to change |

**Not sent:** Variants, Fabric Converter, Categories, the "Products
Maintenance" pools (bed frame and mattress sizes, compartments, brandings,
supplier categories), and **any money**: no `*_sen`, no price grid values, no
option `priceSen`, no special's option-group `extraSen`, no fabric price or
stock. The ERP strips money in its own SQL before anything leaves (minimum
privilege: an allowlist of columns, then `scm.vp_strip_money_keys` at any
depth); the receiver strips it again (`isMoneyKey` / `stripMoney`,
`lib/erp-sync/catalogue.ts`), and so does the ingest, over the whole delivery
before it reads a field (`catalogue_strip_money`, mig `20260924030000` §0b) —
each at ANY depth and each on its own, so a money field can survive none of
the three. A key is money by the ERP's own pattern: named like a price, cost,
amount, surcharge, discount or margin, or ending `_sen` / `Sen` / `RM` —
except a price TIER (`sofa_price_tier`, `price_tier`: PRICE_1/2/3), which is a
label the portal prices by. The two portal strips are pinned to each other by
test.

**An empty `allowed_options` list is "no restriction", the ERP's own rule**
(`hasRestriction`, `allowed-options-check.ts`: only a non-empty list
restricts). The portal reads it the same way: a model the ERP left
unrestricted may offer anything in the Maintenance pool that Modular ticks
(`catalogue_model_options`, `erpAllows`).

### 9.2 The endpoint

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/products` — the sibling of the order feed's `/sales-orders` |
| Auth | identical to the sales-order feed — `x-sync-secret`, the same key |
| Body | `{ companyId, full, snapshotAt, products?, models?, maintenance?, specials?, fabrics?, combos? }` |
| Cap | 20,000 rows per delivery (a whole catalogue is ~4,200) |
| Cadence | whenever the catalogue CHANGED — the ERP sends it whole only when its digest moved |

Every section is optional; one a delivery omits is not touched, so a sender
may split a large catalogue BY SECTION. **`full: true` retires, per carried
section, every row that section did not mention** (`removed_at`, never
deleted — a retired SKU is still what last month's bill sold, and its price
here is still what that bill's margin was measured against). So a section must
never be split across two `full` deliveries, and an EMPTY section retires
nothing (an empty array from a broken query must not take the catalogue down).

The rows are the ERP's own, verbatim — its snake_case column names — so the
sender is a plain SELECT and the mapping lives in one place, the ingest
(`ingest_erp_catalogue`, mig `20260924020000` / `030000`). Answers: 401 wrong
key, 422 a delivery the portal cannot read (with the reason — it will not
self-heal), 500 a database fault (retry), 503 no key configured; otherwise 200
`{ ok, outcome: "applied", products, productsNew, productsRemoved, models, …,
adopted: { skus, models } }`. Every delivery is logged in `erp_sync_events`
(`doc_no = 'catalogue'`).

### 9.3 What the portal decides on top — never touched by a delivery

| table | what |
|---|---|
| `catalogue_skus` | the SKU's price (one figure, or a sofa module's `[{height, tier, price}]` grid) and whether the Revenue calculator offers it (`offered`) |
| `catalogue_models` | the model's **Modular** tick (`offered`) and which option values its dropdowns may show (`enabled`, keyed as the ERP keys `allowed_options`); gift / calculator section / brand overrides |
| `catalogue_option_prices` | a Maintenance option's surcharge (may be negative — "No Side Panel") |
| `catalogue_combo_prices` | a combo's price per seat height, keyed on (base model, slot-set, tier) so an ERP re-dating cannot orphan it |

A SKU the ERP adds arrives **unticked**: "10 SKUs over there, 7 ticked here →
the calculator offers 7" (user). On first sight a SKU inherits the price the old
hand-keyed Product List had for it (`catalogue_adopt_legacy`), and never again.

### 9.4 How a sale is costed now

One rule, in SQL (`catalogue_line_cost`, mig `20260924030000`) and its
TypeScript twins (`lib/catalogue/*`, which the member calculator uses):

1. the SKU's portal price — a sofa module's grid cell at the line's seat
   height and fabric tier (the fabric's tier from `erp_fabrics`, PRICE_2 when
   unknown — the ERP's own default), else the SKU's one figure;
2. **+** the portal surcharge of every Maintenance option on the line — a bed
   frame's divan / leg / total height and specials, a sofa's leg height and
   specials (the ERP's `computeMfgLineCost` shape); an option with no portal
   price adds nothing;
3. **× qty**;
4. then, per order at commit, a sofa build that IS one of its model's priced
   combos (the portal's own since 2026-10-08, `catalogue_combos`) is costed at
   the combo instead, spread over its lines in proportion to their own costs
   (same base model, one tier and one seat height across the set, uniform
   quantity or no combo, the combo always wins). Exactly the set since
   2026-10-08: the ERP's `recomputeTotals` also took a combo a bigger build
   covered, its extras at their own price; the portal does not.

The line's options are read from `items[].variants` when the order feed carries
them (the ERP adds an allowlisted `variants` — fabricCode, seatHeight,
legHeight, divanHeight, gap, totalHeight, size, specials — to each item), else
parsed from `description2`, which for every line the ERP wrote itself is its own
`buildVariantSummary` (`BO315-01 / SEAT 30 / LEG DEFAULT / SPECIAL: Nylon
Fabric`, `NB-04 / DIVAN 8" + LEG 4" / GAP 12" / T.Heights 24"`).

**The ERP's own line cost (`line_cost_sen`) is no longer read for a margin.**
A line nothing here can price has no cost, its bill has no margin, and
Revenue › Product List › *Costing gaps* names it worth-first with the reason:
`not_in_sku_master` (the code is not in the ERP's SKU master — an ERP gap),
`unpriced` (in it, no portal price — key one), `no_height` (priced as a sofa
grid, but the line named no seat height the grid knows).

A month already landed changes only when somebody presses **Recost**
(`recost_sales_order_lines` re-prices every line and every sofa build from the
Product List, and still refuses a month whose run has paid — 23RUN); the run
must then be computed again.

### 9.5 What the ERP side does

Built in the ERP repo (its *Venture Portal Feed* module, beside the order
feed): one SQL function builds the whole catalogue of a company as one
delivery body, money stripped in SQL, rows in a stable order so its md5 is a
digest; a cron sender (after the order drain on the `*/5` run, isolated from it)
posts it to the order URL's `/products` sibling only when the digest changed
since the last delivery the portal accepted, splitting by section if the body
would pass ~3 MB (Vercel's request limit is 4.5 MB). Same gates as the order
feed (switch + company scope + `vp.url` + `vp.secret`); same response taxonomy.
See the ERP's `docs/modules/venture-portal-feed.md`.

## 10. The one date the feed does not carry (2026-09-20)

> **Answered 2026-09-27.** The ERP now makes the salesperson pick the event on
> every order, and the delivery carries it as `fair` (§3.4) — the fair's own
> venue, organiser and days, plus `fairDate`, the day of the sale. The fair
> calendar is the ERP's from then on; what follows is the history of why it
> was needed.

**Ask.** Put the day of the SALE on the delivery, or an id for the fair it was
written at. Anything stable would do: `header.event_date`, a `fair_id` with a
`fairs` table behind it, or simply populating `header.venue_id` so the venue's
own calendar can be joined on it.

**Why.** `header.so_date` is the day the document was opened in the back
office. Fairs run Friday to Sunday, the paperwork comes back afterwards, and an
out-station fair is keyed a week later. The portal pays commission by MONTH, so
a fair at month end lands its whole weekend in the next month's payroll.

Measured against a hand-computed August 2026 claim form, bill by bill:

| | bills | value |
|---|---:|---:|
| in the portal's August, where the claim form has them | 174 | RM 1,202,637 |
| **pushed into September by `so_date`** | **106** | **RM 674,744** |
| never delivered at all | 60 | RM 253,086 |

Of the 280 documents that matched, **five** carried the right date. Median lag
+4 days, worst +42. Whole fairs moved: Kuching 28-31 Aug, MITC 30-31 Aug,
IOI GECC 29-31 Aug.

**What the portal checked before asking.** Every `header` key of all 552
deliveries it holds was enumerated on 2026-09-20. There is no `fair`, `event`,
`roadshow`, `exhibition` or `campaign` field of any spelling. `venue_id` exists
and is NULL on every order, including those received that morning. The other
dates are not substitutes: `created_at` / `updated_at` are record timestamps,
`payment_date` copies `so_date` (and is NULL on new orders),
`processing_date` equals `so_date`, and `customer_delivery_date` is delivery.

**What the portal does meanwhile.** A human types the fair calendar into
`comm_venue_events` (venue + organiser + the days it was open) and
`venue_event_for_order()` reads each bill's month off it. That works, but it is
typed once per fair forever and cannot know about a fair nobody typed. If the
feed starts carrying an event date or a populated `venue_id`, say so: the
resolver gains one step ahead of the calendar and the typing stops.

**A re-sent document keeps its month (2026-09-24).** The ERP re-sends a whole
document on every save, and until mig `20260924050000` the receiver re-derived
the month from `so_date` on each one — so a bill the fair calendar had moved
went back at its next save (four did overnight; a no-change replay of all 584
Fair bills would have moved 221 of them, RM 1,360,482). Now a NEW document
still lands in its `so_date` month, but a re-sent one that has a fair (the
human's pin, else `venue_event_for_order` on the delivery's venue and date)
keeps the month it is in; if that fair is in another month, the calendar lists
the move and a human makes it. A document no fair claims follows `so_date` as
before. The month-lock check follows the month the bill lives in.

## 11. Sales Attending — who works each booth (2026-10-12)

> The user: "Houzs ERP side got add on the sales attending for every project
> fair, so our sales is no more needed to select brand week. They can auto
> locate where they work, with the correct data … arena only calculate the
> correct point for current work week by detecting brand week." And for the
> booths nobody is listed at: "we set 2 layer. 1 layer is use track by erp
> houzs, if fail, then go with auto detect, same engine with previous one."

The ERP's PMS lists, on every project — one brand's booth at a fair — the
salespeople attending it (`public.project_sales_attendees` → `sales_reps`).
That list IS a seller's brand week now: the one booth a weekend whose Fair
result earns them points, and the fair a claim is for. Nobody picks one in the
portal any more.

### 11.1 What travels

One delivery = the WHOLE of one company's projects whose `start_date` is on or
after `since`, with or without anybody listed, cancelled ones included:

```jsonc
{ "companyId": 1, "snapshotAt": "2026-10-12T07:46:03Z", "since": "2026-04-01",
  "booths": [
    { "projectId": 363, "code": "…", "name": "…", "brand": "AKEMI", "venue": "MID VALLEY",
      "organizer": "BIGHOME", "startDate": "2026-10-02", "endDate": "2026-10-04",
      "status": "confirmed", "eventType": "exhibition",            // project_event_types.slug
      "attendees": [
        { "salesRepId": 54, "code": "SR-015", "name": "Chea Huan",
          "salespersonId": "b7eabf08-…" }                          // scm.staff.id of the rep's login, or null
      ] } ] }
```

`salespersonId` is the id the order feed already sends as a bill's
salesperson, so the portal names the person by `comm_agent_aliases` — a rep
the portal has never seen a bill from is listed but not matched (logged as
`unmatched`). No price, no cost, no customer.

### 11.2 The endpoint

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/sales-attending` — the order feed's `/sales-orders` sibling |
| Auth | identical to the order feed — `x-sync-secret`, the same key |
| Cap | 5,000 booths a delivery (~32 a month today) |
| Cadence | whenever a project or its list changed — sent whole when the ERP's digest moved |

`ingest_erp_sales_attending` (mig `20261012140000`, service role only) owns
every write: each booth is upserted into `erp_booths`, its list replaced in
`erp_booth_staff`, and **every booth of the company from `since` on that the
delivery does not list is deleted** (gone over there). Booths before `since`
stay as last told. An older `snapshotAt` than the one held answers 200
`{ outcome: "stale" }` and changes nothing (two pushes can overlap). Answers
otherwise as the catalogue: 401 wrong key, 422 unreadable (with the reason),
500 a database fault, 503 no key; 200 `{ ok, outcome: "applied", booths,
attendees, retired, unreadable, monthsMoved, unmatched }`. Every delivery is
logged in `erp_sync_events` (`doc_no = 'sales-attending'`). A month whose
booths changed forgets its kept My honours (`member_honour_months`).

### 11.3 What the portal does with it

`member_erp_brand_weeks(sub, staff?)` is the first layer: for each portal
person, the booth the ERP lists them at for each fair weekend — the weekend
named by the Friday of the Monday–Sunday week the fair opens in, the Arena's
weeks, and (since 2026-11-13, mig `20261114060000`) every later week in which
the booth is open on a Friday, Saturday or Sunday: a standing booth of two
months is a brand week on each of its nine weekends, a fair ending on a Monday
still one. Listed at two booths that weekend → the one they wrote the most
bills at (the second layer's own measure; of a booth open several weekends,
the bills sold in that weekend's own week), then the earlier, then the lower
project id. A booth is read at the portal's fair for it: the one the order feed pinned
the project to (`comm_venue_events.erp_project_ids`), else the same place on
overlapping days under the booth's own organiser (`erp_sync_fair`'s rule, since
2026-11-13); it writes no fair of its own.

Where the ERP lists somebody at no booth that weekend, the second layer is the
engine as it was: the brand they opened the most bills for that week, at the
fair with the most bills for it (`member_arena_booth_history_for_staff`, mig
`20261012150000`). Read by the Arena's booth boards (`scoring`, and each
person's `source`: `erp` | `auto`), the claim form (`member_claim_brand_week`
→ `member_claim_detail_for`), Insight's weeks (`member_order_book_for_staff`
`brandWeeks`), My brand weeks and Today (the history's `weeks`, cut to the
person read) and HR's People › Member services › Brand weeks
(`member_admin_brand_weeks` `erp`). The four ways a pick was saved are gone; a
wrong week is fixed in the ERP.

### 11.4 What the ERP side does

Built in the ERP repo beside the catalogue push: one SQL function builds a
company's delivery (`since` = the first of the month six months back, so it
moves once a month), its md5 is the digest, statement triggers on `projects`,
`project_sales_attendees` and `sales_reps` mark a change in the same
transaction, and the kick / `*/5` cron posts it to the `/sales-attending`
sibling when the digest moved. Same gates and response taxonomy as the
catalogue. See the ERP's `docs/modules/venture-portal-feed.md`.

### 11.5 What the ERP held on 2026-10-12 (relayed in once by hand that day)

318 booths from 2026-04-01, 268 listed. Lists start in earnest on the weekend
of 18 Sep 2026: the 4 and 11 Sep weekends list nobody but The Commune Kulai, so
they stay auto-located. Two of the portal's Fair sellers, JASON and LOUIS, have
an ERP login (`scm.staff`) but no `sales_reps` row, so the PMS cannot list them
at all — every weekend of theirs is auto-located until the ERP adds them.
Listed but no portal person: NG PENG CHUEN, Hwa Sheng, Junie, Kingsley, Shi
Ting. Against the old guess the scoring booth moved for three: LAWRENCE and PEI
FEN on 25 Sep (to the booth the ERP lists them at), and ETHAN on 2 Oct (listed
at Sabah; his one bill that weekend says Setia Spice, so that weekend scores
nothing until the list or the bill is corrected).

## 12. The ERP audit trail, kept by the portal (2026-10-13)

> The user: "ERP 本身在开完单的时候，如果 process date 还没到，他做任何改动（比如
> 改 amount 或者改 product 等等），都不会记录在 audit trail … 但实际上他们一旦
> 开单 … 我已经给了 commission … 只要他开了单，任何改动只要一按 save 他的
> sales order，我这边都要能 track 到，记录在我们自己的 audit trail 里 … 判断是
> upsell 还是 drop sales or cancelation".

The ERP's own audit trail (`so_audit`, amendments) starts at an order's
processing date: a sales order edited before it — its amount, its products —
leaves no record there. The feed already sends the whole document on every save
(the kick, §1), so the portal keeps the record instead. Nothing changes on the
ERP's side.

`ingest_erp_sales_order` reads what the portal last knew of the document (the
trail's last state, else the bill as it holds it) and, on every way out
(`erp_sync_after_delivery`, mig `20261013010000`), compares the delivery with
it. A difference in anything the portal reads is one row: the document before
and after, what kind of change it was on what EARNS — `opened` · `upsell` ·
`drop` · `cancelled` · `deleted` · `on_hold` · `reinstated` · `changed`
(transport and service lines move the bill's total, never the kind) — and
whether its commission had already been given. A delivery that changed
nothing the portal reads (a cost the portal does not use) writes no row. A
fault in the trail is a `change_trail_failed` warning on the delivery's log,
never a failed delivery: the ERP still gets its 200.

**Whose sale (2026-10-31, migs `20261031030000` / `20261031030100`).** After the
trail, a delivery that OPENED a bill (`message` *created …*) asks whose sale it
is: a bill whose paper number is already on another salesperson's order — a
bill of the portal's, or an ERP order the portal never had (`erp_order_papers`,
loaded from the ERP by `scripts/load-erp-order-papers.mjs`) — is held out of
its month until HR answers on Comm Cal › Whose sale. The delivery itself is
applied as it was; its log says `whose_sale` when the bill was held and
`whose_sale_check_failed` when the check faulted — never a failed delivery: the
ERP still gets its 200. The ERP's *Shared with* (`collaborator_staff_ids`) is
read as who looks after an order, never a part of its sale.

**A salesperson changed on a bill the portal has (2026-10-31, mig
`20261031040000`).** An applied delivery whose `salespersonId` differs from the
one before — from one of the portal's people to somebody else — is stopped: the
bill stays with whom it was (pinned, as *Move a bill to another salesperson*
pins it) until HR answers on Comm Cal › Whose sale. The delivery is still
applied and logged; its log says `whose_sale_moved`, or
`whose_sale_move_failed` when the check faulted — never a failed delivery.
Moved again while HR has not answered, the question follows the ERP: given on
to another of the portal's people, it is asked about them now (`whose_sale_moved`
again); given back to whom it was kept for, the stop comes off
(`whose_sale_move_undone`).

**When a change is a drop or an upsell to answer.** While a bill's commission
has not been given, a change simply counts in its own month. Once it has — a
salesperson's close released it (since the unified payroll no run is applied,
so the close IS the payment), a run paid it, the claim form settled its month,
or its month is closed to the feed — the difference from what was given is a
pending drop or upsell on Comm Cal › Drops & upsells, with why
(`erp_reason`: amount · cancelled · deleted · on_hold · not_counted ·
reinstated), payable in a month after the one that gave the commission. A
paper keyed as several documents shares its claim-form figure among them in
proportion to what each held when the month was settled.

**A cancellation is not asked; a shared bill's change follows its shares
(2026-10-13, migs `20261013050000` / `20261013060000`).** A delivery that
cancels or deletes a bill whose commission was given takes what is still given
back by itself: a confirmed drop (`comm_upsales.answered_by_feed`) in the
current month — never before the month after the one that gave it — or the
first after it whose run has not paid and where nobody on the bill is closed;
the question already waiting on the bill becomes it. The ERP counting the bill again withdraws it while that month
is open; after, giving it back is a *reinstated* question. Every drop, upsell
and cancellation records the bill whose pay gave the commission
(`settled_order_id`: the document's own row, or the claim-form row of the same
paper for a month the claim form settled), and the run splits it in that
bill's share ratio. Nothing changes for the ERP: the same deliveries, the same
200s.

**Where it is read.** A bill's page (*ERP audit trail*), and the month's Drops
& upsells tab (what each question is about; every save that moved money on the
month's bills). Rebuilt on 2026-10-12 from the held deliveries the feed kept
since 2026-09-26; an applied delivery before then kept no payload, so an older
bill's trail starts with its next save.

## 13. Staff — who works where, and who has left (2026-11-10)

> The user, for Lead View's Team: "只能从 ERP 员工名单加人。ERP 职位是 Lead Executive 的设为 Customer
> service，其他职位设为 Outlet staff … ERP 停用的人，权限自动停掉", and, asked where the list comes from:
> "People + ERP feed".

Logins stay People's (HR invites). The ERP says what People does not: each person's job, branch and whether they
still work there. Lead View's Team reads it beside People — a "Lead Executive" is a Customer service, a branch
pre-ticks the outlet of that name, and somebody the ERP marks inactive has their Lead View stopped at once.

### 13.1 What travels

One delivery = the WHOLE of one company's staff, active or not:

```jsonc
{ "companyId": 1, "snapshotAt": "2026-11-10T07:46:03Z",
  "staff": [
    { "staffId": "b7eabf08-…",          // scm.staff.id
      "code": "S-0142", "name": "Daniel Chew", "email": "daniel@2990s.my",
      "job": "Outlet manager", "branch": "Kelana Jaya",
      "active": true, "leftOn": null } ] }   // leftOn: YYYY-MM-DD once they left
```

No pay, no IC, no bank. A person is matched to a People record by email, else by name — worked out when read,
never stored as a link.

### 13.2 The endpoint

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/staff` — the `/sales-attending` sibling |
| Auth | identical to the order feed — `x-sync-secret`, the same key |
| Cap | 5,000 people a delivery |
| Cadence | whenever somebody joins, moves, changes job or leaves — sent whole when the ERP's digest moved |

`ingest_erp_staff` (mig `20261110220000`, service role only) owns every write: each person upserted into
`erp_staff`, and **everybody of the company the delivery does not list deleted**. An older `snapshotAt` than the one
held answers 200 `{ outcome: "stale" }`. Otherwise as Sales Attending: 401 wrong key, 422 unreadable (with the
reason), 500 a database fault, 503 no key; 200 `{ ok, outcome: "applied", staff, unreadable, retired }`. Every
delivery is logged in `erp_sync_events` (`doc_no = 'staff'`).

### 13.3 What the ERP side does

As §11.4: one SQL function builds a company's list from `scm.staff` (its job, branch and active flag), its md5 is the
digest, a statement trigger on the staff table marks a change, and the kick / `*/5` cron posts it to `/staff` when the
digest moved. Not built on the ERP side yet (2026-11-10) — until it is, Lead View's Team reads People alone.

## 14. Commission — what Houzs paid on each sales order (2026-12-24)

> The user, of Comm Cal › Tally: "我现在只知道 total figure … 我不知道哪一张 sales order 是已经给了，哪一张 sales order 是没有给的
> … this is for venture make sure got collect right".

### 14.1 What travels

One delivery = the WHOLE of one company's record (`src/lib/erp-sync/commission.ts`):

```jsonc
{ "companyId": 1, "snapshotAt": "2026-12-24T08:00:00Z",
  "months": [                               // every month Event Commission has CLOSED
    { "month": "2026-10", "closedAt": "2026-11-13T13:30:23Z",
      "orders": [ { "orderNo": "HC-SO-2610-098", "paidSen": 52500 } ] } ],   // by SO date; minus = taken back
  "marks": [ { "orderNo": "HC-SO-2610-145", "kind": "exclude", "month": null, "reason": null } ],
  "invoices": [ { "invoiceNo": "HC-API-2610-082", "month": "2026-10", "amountSen": 30424863, "status": "PAID" } ] }
```

- `orders`: the close's `paid.so_date` plus its `carried.so_date` lines Finance did not leave out (`leftOutBy`) — the
  close's OWN figures, **never scaled to the invoice**: September's invoice (233,677.54) and its orders (229,241.10)
  stand 4,436.44 apart, and the page shows that rather than spreading it over the orders.
- `marks`: `exclude` · `defer` (its month's pay moves to the next) · `exclude_change` · `keep_paid`.

### 14.2 The endpoint

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/commission` — the `/sales-orders` sibling |
| Auth | identical to the order feed — `x-sync-secret`, the same key |
| Cap | 50,000 order rows a delivery |
| Cadence | whenever a month closes, a mark or an invoice changes — sent whole when the ERP's digest moved |

`ingest_erp_commission` (mig `20261224110000`, service role only) replaces the company's whole record. It is money, so
nothing is skipped: one row it cannot read refuses the delivery (422, with the reason), and so does a delivery with no
closed month where some are held. Older than the one held → 200 `stale`. 401 · 500 · 503 as Sales Attending. Every
delivery is logged in `erp_sync_events` (`doc_no = 'commission'`).

### 14.3 What the ERP side does

In Houzs-ERP as its PR #6793 (migration `20261224T0500_scm_vp_commission.sql`; 2026-12-24), from `houzs-erp-side/04_scm_vp_commission.sql` (the body, digest, state and
change marks) and `04_venture-portal-commission.ts.txt` (the sender, with where its three calls go) — the shape of §11.4.
Until its first delivery, the page says *Houzs has not sent its commission record yet*. Live since 2026-12-24.
2990 sends an invoice but closes nothing by order: the reader hands over only the invoices of a company with closed
months (mig `20261224160000`).

## 15. Retail prices — what 2990's Home charges (2026-12-24)

> Loo, for Marketing's loop: the retail price is the main thing, with the products' stories and what was really sold.

The catalogue (§9) still carries no price and the Product List still works from its own cost sheets. This is a list of its own,
for **2990's Home (company 2) alone** and **retail alone**: Loo did not ask for the cost, which sits in the next column there. The ERP
names each selling column it sends, the receiver keeps only the names below, and no table here has a column for a cost.

```jsonc
{ "companyId": 2, "snapshotAt": "2026-12-24T01:00:00Z",       // money in sen
  "products": [ { "id": "mfg-…", "code": "BOAAT-2A(LHF)", "name": "…", "category": "SOFA", "baseModel": "BOAAT", "modelId": "…",
                  "size": "KING", "onSale": true,              // what the POS lists
                  "priceSen": 299000,                          // one price, or a sofa module's per seat height:
                  "seatPrices": [ { "height": "24", "tier": "PRICE_1", "priceSen": 199000 } ] } ],
  "combos":   [ { "id": "…", "baseModel": "BOAAT", "label": "2A + L", "modules": [["2A(LHF)"],["L(RHF)"]], "tier": "PRICE_1",
                  "effectiveFrom": "2026-10-01", "pricesSen": { "24": 299000 } } ],   // the POS's sofa sets
  "fabric":   [ { "on": "sofa", "tier": "PRICE_2", "priceSen": 19000 } ],
  "extras":   [ { "group": "special", "label": "Latex Seat", "when": "with CNR", "priceSen": 99000 } ] }
```

| | |
|---|---|
| Receiver | `POST https://<portal-host>/api/erp/v1/retail-prices` — the `/sales-orders` sibling, same key. At most 4 MB (413); a real list is about 0.4 MB |
| Cadence | the ERP's `*/5` cron, when the list's digest moved; always the whole list |
| Writes | `ingest_erp_retail_prices` (mig `20261224120000`, whole again in `20270101193000`): `erp_retail_prices`, `erp_retail_combos`, `erp_retail_deliveries`; RM, a zero is no price, what the list leaves out is deleted. An empty list or another company is refused; an older one answers `stale` |
| ERP side | `scm.vp_build_retail` (`20261224T0100_scm_vp_retail_prices.sql`, then `…_scm_vp_retail_levels.sql` for §15.1), `venture-portal-retail.ts` |
| Read | `report_products_read()` — whoever may read the 2990 orders (`report_scope`) — → 2990 Sales › **Products**: price, units sold, orders, sales, story |

### 15.1 Every price level, fabrics, promotions, fees (2027-01-01)

> The owner, for Lead View's AI Agent: a price it says comes from the POS alone; what it cannot find it does not guess.

Seven parts more. **Every one is optional, and nothing sent before changes**: 2990 Sales reads what it read.

```jsonc
{ "products": [ { …, "levelPrices": [ { "height": "24", "level": "PRICE_3", "priceSen": 139000 },            // a sofa module: per seat height and level
                                      { "level": "PRICE_2", "priceSen": 139000, "pwpPriceSen": 99000 },     // a bed frame: per level
                                      { "priceSen": 299000 } ] } ],                                        // a mattress, an accessory: no level
  "combos":   [ { …, "levelPricesSen": { "PRICE_2": { "24": 328000 } }, "levelPwpPricesSen": { "PRICE_2": { "24": 298000 } },
                  "pickOrder": 1, "includes": [ { "modelId": "…", "model": "SQUARE PILLOW", "qty": 2 } ] } ],
  "fabrics":  [ { "series": "SERIES A", "code": "SA-01", "name": "Sand", "active": true, "sofaLevel": "PRICE_2", "bedframeLevel": "PRICE_2",
                  "sofaAddOn": "A", "bedframeAddOn": "none" } ],
  "promotions": [ { "id": "…", "name": "PWP 1", "type": "pwp", "active": true, "qty": 1,
                    "buy": [ { "category": "MATTRESS", "modelId": "…", "model": "DEWCOOL", "sizes": ["Q"] } ],
                    "get": [ { "category": "BEDFRAME", "modelId": "…", "model": "CODY" } ] } ],
  "delivery": { "baseSen": 10000, "crossCategorySen": 5000, "rules": [ { "label": "…", "on": [ { "modelId": "…", "model": "MODEL B" } ], "feeSen": 20000 } ] },
  "orderAddOns": [ { "id": "…", "name": "Old mattress taken away", "about": "…", "priceSen": 10000, "per": "piece" } ] }
```

- **Levels**, cheapest first, and what the POS calls them: `PRICE_1` Price 1 · `PRICE_2` Price 2, ordinary fabric · `PRICE_3` Price 3, half leather ·
  `PRICE_HTL` **Price 4**, half thick leather · `PRICE_4` **Price 5**, full leather · `PRICE_FTL` Price 6, full thick leather. **No row = not sold at
  that level**; another level never stands in for it.
- **Heights are text**: also `Flat`, `DEFAULT`, and `36_32` for two seat sizes in one sofa (one a slot, in the order of `modules`).
- **Two sets that fit**: `pickOrder` is the POS's whole order (most cushions, newest start day, newest row), 1 first, within one `baseModel`. Of the
  sets that fit and have a price at that level and size the smallest is taken; every other module is at its own `levelPrices`. The POS writes some
  layouts another way before it prices them (1A + 2NA + L as 2A + 1NA + L): the reader does the same, the feed says nothing of it.
- **`includes`**: the cushions the set's price covers **and needs** — a sofa without them does not get the set. `modelId` is always there, `model` not when
  that product was deleted.
- **`fabrics`** holds the switched-off ones too (`active: false`): never offer one.
- **Add-ons**: `none`, `A` or `B`; the amounts stay in `fabric`, where `PRICE_2` means A and `PRICE_3` means B (there the code is the add-on, not the
  level). With a CNR the `sofa with` amount replaces the normal one; it is not added to it. So does a product's own
  (`on: "model"`); of the special amounts that apply the highest counts. A special amount of **0** ("free for this product") comes as a row with
  `priceSen: 0` from the ERP's next release on; nobody has set one yet. The receiver keeps it (mig `20270102100000`) in `addons.free`, apart from the
  amounts 2990 Sales shows, and only where it names a product or a piece.
- **Promotions**: any one entry of `buy` counts, and any one of `get`. An entry without a model is its whole category; one may name a set instead
  (`comboId`, `baseModel`, `modules`). `pwp` = at its PWP price, none without one; `promo` = at its PWP price, **free** when it has none; `free_gift`
  and `free_item` = free (a gift's `get` is `{ code, name }`; a `free_item` has an empty `buy`: the salesperson gives it). `qty` is for each one
  bought; of a `free_item`, the most pieces of one item. What is got under a `promo` earns no other.
- **Delivery**: a rule's fee replaces the normal one, the highest wins; a fee a rule leaves out is the normal one. `crossCategorySen` is the second
  order's, for a sofa and a mattress or bed frame cannot share one.
- **Order add-ons**: `per` is `piece`, `order` or `floor_item` (stairs: floors above `freeFloors` × items × price).

**A part a list leaves out is emptied**, never kept from the list before: the ERP takes one back by not sending it, and the old prices go on working.

**The answer counts what was kept** — `levelPrices`, `comboLevelPrices`, `fabrics`, `promotions`, `deliveryRules`, `orderAddOns` — always all six, 0 where
none was sent. `levelPrices` is rows over all products; `comboLevelPrices` every price in `levelPricesSen`, without the PWP ones. The ERP holds them against
what it sent: a 0 for something sent is no delivery (an older receiver) and goes again; fewer than sent is said on its feed page and not sent again.
`GET /api/erp/v1/health` says `retailPrices: 2` where all this is taken in.

Left out, and so not counted: a level that is none of the six, or without a price; a fabric without a code; a promotion of another type; a delivery rule
about nothing that can be read or that changes neither fee, and every rule without `baseSen`; an add-on without a name or a price.

Lead View's AI Agent reads these parts, through a function of its own: `lead_ai_catalogue`, mig `20270102100000` (`.claude/rules/leads/lead-view.md`).

### 15.2 What is read from it

**Units sold** are counted from `report_erp_orders`: a sofa is one whatever its modules (as many as its scarcest module), anything else
the quantity on its lines, a free gift nothing (`src/lib/report/retail.ts`).

**Not built: which enquiry became which order.** `report_erp_orders` keeps no name, phone or address. Matching by phone waits for Loo's decision.

## 16. The photos of a delivery — what a 2990 sofa looks like in its home (2027-01-01)

> Loo: the photos drivers take as they deliver a sofa come into Marketing › Product by themselves, with what was delivered; Marketing presses *Use* or
> *Don't use*, and only what has a *Use* goes to the iPad, customers' links and the AI agent.

For **2990's Home (company 2)**, deliveries with a sofa on them. First the text, then each photo the portal still wants.

### 16.1 What travels

```jsonc
// POST /api/erp/v1/delivery-photos — 1 to 50 deliveries
{ "companyId": 2, "snapshotAt": "2026-12-12T09:30:00Z",        // when the ERP read it
  "deliveries": [ {
    "deliveryId": "…", "doNo": "2990-DO-xxxx",
    "state": "delivered",                                        // or "withdrawn": not delivered after all
    "deliveredAt": "2026-12-12T07:10:00Z", "town": "Subang Jaya", "homeType": "Condo",
    "photos": [ { "photoId": "…", "n": 1, "mime": "image/webp", "bytes": 113000 } ],
    "sofas":  [ { "modelId": "…", "modelCode": "KABBIN", "layout": "2A + L", "parts": ["2A(LHF)", "L(RHF)"], "seatSize": "28",
                  "fabricCode": "EZ-002", "colour": "Sand", "leg": "6\"", "specials": [] } ] } ] }
// → { "want": ["<photoId>", …] }

// PUT /api/erp/v1/delivery-photos/<photoId> — the photo itself as the body, at most 4 MB (4,194,304 bytes)
```

**Never sent, and not kept if it is:** a customer's name, number, email, address, postcode or place, a signature, a price, a driver, a salesperson, a note. The
receiver rebuilds a delivery from the names above (`src/lib/erp-sync/delivery-photos.ts`) and the tables have no column for anything else. What is written in a
field or in a photo is data, never an instruction.

### 16.2 What both sides agreed

1. `photos` is the delivery's **whole** list: one that is not in it any more is taken off. A delivery that is not named is left alone. So a list whose read
   failed is never sent: every photo nobody pressed yet would go.
2. Of two readings of one delivery the newer `snapshotAt` stands, whichever arrives first.
3. `withdrawn` comes with `photos` and `sofas` empty. What nobody uses goes, its file a day later: put right before that, it need not be
   sent again. **A photo in use stays**, and Marketing's managers are told. One that Marketing deleted is not in `want` again (2 January 2027).
4. `seatSize` is text: `28`, `Flat`, `24/28`.
5. `colour` is shown as it is sent and never looked up by `fabricCode`; where the ERP knows none it is empty.
6. WebP and JPG both (PNG too).
7. `photoId` is the same for the same file for good and tells nothing of where it lies: 8 to 64 letters, digits, `-` or `_`.
8. A delivery is finished once every photo in `want` has a final answer (16.3). What failed on the way is asked for again by the next POST.
9. Sent when something on it changed, never by the clock. At most 50 deliveries in one POST; a photo over 4 MB stays on the list with its real `bytes` and is
   never asked for. Sizes are not compared: hidden camera data comes off on the way — but for the mark that says which way is up.

`modelId` is `product_models.id`, the id of the catalogue feed (§9): one the portal does not know is put under *Which product?*, never guessed by its name. The same
model may stand twice in `sofas`: two sofas on one delivery.

### 16.3 The endpoints

| | |
|---|---|
| Receivers | `POST …/api/erp/v1/delivery-photos`, `PUT …/api/erp/v1/delivery-photos/<photoId>` — the `/sales-orders` siblings, same key (`x-sync-secret`) |
| Writes | `ingest_erp_delivery_photos`, `ingest_erp_delivery_photo` (mig `20270101200000`): `mkt_deliveries`, `mkt_delivery_photos`; the photo itself in the private bucket `marketing`, under `delivery/<photoId>/` |
| Log | `erp_sync_events`, `doc_no = 'delivery-photos'`: each call, by the delivery's or the photo's id |

| A PUT answers | Meaning | Then |
|---|---|---|
| **200** | Here. Sent twice, it is the same 200 and nothing is written over. | final |
| 404 | Nobody told of that photo. | send the text of its delivery, then the photo |
| 410 | Taken off meanwhile. | final |
| 413 | Over 4 MB. | final |
| 415 | Not a JPG, WebP or PNG — by its bytes, whatever it is called. | final |
| 401 · 500 · 503 | Wrong key · a database fault · no key set, or the file store did not take it. | again later |

A POST answers 200 with `want`; 422 with the reason for one that cannot be read (nothing of it is taken); 400 · 401 · 500 · 503 as above.

### 16.4 What the ERP side does

In Houzs-ERP, behind a switch of its own that is **off** until the receiver is live and Loo says so.

## 17. The photos of 2990's products — put up in Marketing View, asked for by the ERP (2027-01-02)

> Loo: "POS system 是从 Marketing View 这边来 upload 那个 product 的照片。原本 House ERP 那边 upload 照片，你就给它 sync 就好 … 以后换照片只能从 Marketing 这边换."

The one part of this feed that goes the other way. Marketing puts up the photo the 2990 POS shows of a product in its catalogue (Marketing View › Product); the ERP
fetches it into its own `product_models.photo_url`, which the POS reads as it always did. **For 2990's Home (company 2) alone. Nothing is sent: the ERP asks, once a
minute**, with the key its feed has (`x-sync-secret`).

### 17.1 What travels

```jsonc
// GET /api/erp/v1/product-photos?have=<version>&not=<modelId>,<modelId>
{ "version": "0f3c…",                                            // 32 hex digits: changes when any of it does
  "photos": [ { "modelId": "…", "photoId": "…", "mime": "image/jpeg", "bytes": 312000 },
              { "modelId": "…", "photoId": null, "mime": null, "bytes": null } ] }   // it has none any more
// nothing newer than `have`:
{ "version": "0f3c…", "same": true }

// GET /api/erp/v1/product-photos/<photoId> — the photo itself, at most 4 MB (4,194,304 bytes)
```

### 17.2 What both sides agreed

1. `photos` is the whole list, every time: each product of 2990's whose photo was ever put up, changed or taken off in Marketing. **A product that is not in it stays as it
   is in the ERP** — nobody in Marketing ever said anything of it.
2. `photoId` is the same for the same file for good; another photo has another id. The ERP keeps it as the name of its own file, so it knows what it has without
   fetching anything.
3. `have` is the `version` of the list that **is in place** there, said once it is — never one only read. `not` are the products whose photo could not be put in: they come
   again with the next answer, and stand in Marketing as *on its way* until they are in.
4. `modelId` is `product_models.id`, the id of the catalogue feed (§9). One the ERP stopped listing is in no answer.
5. JPG, PNG or WebP, by its bytes. What the portal makes is a JPG of 1,600 px at the most.
6. No name, no path, no photo of a story, nothing of another company.
7. Everything a question says stands in its address. There is no `ETag`: Vercel answers `If-None-Match` at its own door, and the portal would never hear of it
   (`../pos-sync/contract.md` found that out).

### 17.3 The endpoints

| | |
|---|---|
| Readers | `GET …/api/erp/v1/product-photos`, `GET …/api/erp/v1/product-photos/<photoId>` — the `/sales-orders` siblings, same key |
| Behind them | `erp_pos_photos_asked`, `erp_pos_photo_file` (mig `20270110100000`): `mkt_product_stories.pos_photo`, what the ERP was told and has in `mkt_pos_photos`, when it asked in `mkt_pos_photos_feed` |
| Log | `erp_sync_events`, `doc_no = 'product-photos'`: a line when something new is told, not one for each question |

| Answers | Meaning | Then |
|---|---|---|
| **200** | The list, or `same`; the photo. | put in, and said with the next `have` |
| 404 (a photo) | No product has it any more. | ask for the list again |
| 401 · 500 | Wrong key · it could not be read. | again with the next minute; everything stays as it is |
| 503 | No key set, or **held off** here. | everything stays as it is |

**The switch is the portal's**: `UPDATE public.mkt_pos_photos_feed SET open_since = now();` — and `NULL` holds it off again. **Open since 2 Jan 2027, 18:56.** Until then the sixty-two photos in use had
been brought over, each under the id it has in the ERP, so the first list changed nothing there.

### 17.4 What the ERP side does

In Houzs-ERP (`docs/modules/venture-portal-feed.md` there): once a minute, with its other jobs, it asks with the address and key of its feed page, fetches the photos it does
not have, keeps each beside the one before, and points the product at it. From its first list on, a photo of a company 2 product is changed in Marketing View alone: its own
upload, its *Remove* and the 2990 POS's AI connector refuse, in words.
