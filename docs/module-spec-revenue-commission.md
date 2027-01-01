# Module Spec — Revenue Department Commission Payroll

Status: **DRAFT.** Rules briefed 2026-08-31 and implemented in the engine.
Blocking gaps: the ~39 salespeople do not exist in the staff master, the KPI
product list has not been chosen, the brand↔Item-Code mapping is only known for
Akemi, and **the ERP export carries no cost, so the whole margin layer cannot
run yet** (§12).
Owner: Principal + HR.
Related: `module-spec-phase3.md` (HR Costing), `db-schema.md`, `DESIGN.md`.

Programme scope: the original percentage ladder, unlimited group/override
roll-up and one-rung progression below describe **Fair**. IR's confirmed
exceptions and current implementation boundary are in **§15**; do not
cross-apply the two programmes.

---

## A brand on its own commission scheme (2990s) — 2026-11-12 amendment

Adds to §4 (the components), §4.6 (margin) and §14 (the ERP feed). The user,
2026-11-11, of the sales orders of 2990's Home (ERP company 2) that Fair's
team sells: "依然算作 Fair 的 revenue … 唯一不同的是看不到 margin，因为 2990s
本身没有 calculate 进 margin，它是跟着自己独立的一套 commission scheme。整个提成
逻辑一样，只是它的 top rank 抽成是 8%（以此类推，每级往下调 1%）"; and of the
orders 2990s' own salespeople key: "不需要把 sales order export 过来这边算薪水".

| | |
|---|---|
| The brand | `comm_brands.own_scheme` (it follows its own scheme) and `comm_brands.erp_company_id` (every sales order of that ERP company is this brand's). Fair's **2990S** — "2990s", company 2 |
| Which orders | only those a team member sold: the receiver skips a NEW document of that company whose salesperson is not on the sub-department's team in the month of the sale (`erp_sync_outside_team`; `docs/erp-sync/contract.md` §3) |
| C1 | the same sales, paid at the rank's rate FOR THE BRAND — `comm_rank_defs.brand_rates` (by the brand's id): Team Leader 8%, Senior Team Assistant 7%, Team Assistant 6%, Senior Revenue Specialist 5%, Revenue Specialist 4%. A rank with none pays the nearest rank below that has one (`brandRateOf`). Edited on Rules › Ranks |
| C4 (override) | the uplines' differential, read on the brand's rates and kept apart from the other bills' |
| Margin (§4.6) | none: no penalty, not in the month's margin or its incentive, never a bill waiting for a cost. No Product List, no calculator in the Quote |
| C2 (KPI) | the sub-department's KPI items are not found on such a bill; the brand's own KPI items (Upgrade fabric, Upgrade latex seat — the user's list) are a later change |
| Everything else | as any bill: the rung and group sales, promotion, the deposit gate, shares, half comm, drops and upsells, the month's cards and Commissionable value, the directors' threshold |
| The engine | `EngineInput.ownSchemeBrands`, `Rank.brandRates`, `ownSchemesOf` (`lib/commission/engine.ts`, `brand-rates.ts`) |
| Database | `20261112003700_brand_own_scheme` |

The rules and their history: `.claude/rules/revenue/comm-cal.md` › 2990s.

---

## Open Bill is gone — 2026-10-31 amendment

Supersedes §4.4 (C3) and every line below that names Open Bill — what they say
is what was. The user: "deltet the open bill in revenue team, cause this rules
is no longer needed, anythigns related to this, may delete as well". It paid
once — Fair's August 2026, by the claim form, never by the portal — and both
schemes had it off.

| | |
|---|---|
| The engine | no C3: a statement is C1 + C2 (KPI) + C4 (override) + margin incentive + group incentive — the five `components_tally` checks |
| Comm Cal | no Open Bill tab, column or page (`…/[period]/open-bill` is gone; `?view=open` opens Sales); no picker on All bills; the payroll bar's scheme switches are margin and KPI |
| Rules | no Open Bill tab (`?tab=open-bill` opens Scheme rules), no *Open Bill bonus* switch, no rates |
| Bills | *Don't count* / *Count again* / *Move to another salesperson* take and give back no pick; the ERP feed and a file import suggest none; a bill's *#N of the day* (`sequence_in_day`) stays |
| Revenue app | a month and a bill carry no Open Bill; August's portal working no longer shows what the claim form paid for it |
| Database | `20261031210000_open_bill_gone`: `comm_open_bill_rules`, `comm_open_bill_months`, `sales_order_open_bill_tags`, `comm_open_bill_on()`, the suggestions, `comm_statements.open_bill_bonus`, `comm_schemes.enable_open_bill` / `open_bill_basis`, an exclusion's remembered pick — gone. Kept: the enum value `comm_component.open_bill`, and `sales_order_reassignments.open_bill_*` (empty; `erp_sync_note_seller_move` still reads the rank) |

The rules and their history: `.claude/rules/revenue/comm-cal.md` › OPEN BILL IS GONE.

---

## Send to payroll — 2026-09-27 amendment

Supersedes the button of the 2026-09-11 amendment below (*Compute & sync
payroll*). The month page works a month's commission out LIVE, from the ERP's
bills, every time it opens. **Payroll holds only what was sent.** The user read
the live figure as already synced (本来它就一直都在 sync 的，不是吗？) — and
September 2026, the first month the portal pays, had never reached payroll: its
one computed run carried six warnings, and any warning stops the sync.

| | |
|---|---|
| Where | the **payroll bar** under the month's cards: *Not in payroll yet* · *In payroll · RM X* (matching, or moved since — by how much and for how many people) · the month's payroll closed · *Settled by hand* |
| Send | **not in the bar** — see *Send is per salesperson* below |
| What stops it | listed in the bar, live and by NAME — the engine's warnings plus unmatched agents |
| Closed | `commission_payroll_closed(period)` asks the guard the writes use; HR cannot read `payroll_runs` or `period_locks` itself |
| What the month pays | the scheme switches sit in the bar (*This month pays*) |

The section at the foot of the page that held the saved run's hero, its
warnings, *Recompute & sync payroll*, the Open Bill cost tab, the payroll
adjustments table, the below-margin list and the hand-typed upsales (§4.8) is
gone (user: 下面这整个东西就不需要存在了). A person's payroll adjustment stays on
their statement page.

**Send is per salesperson (same day).** The bar shipped with a whole-month
*Send RM X to payroll* (`send_commission_to_payroll`: refuse any warning,
replace a run already in payroll in one transaction) and *Take back*
(`reopen_commission_run`). Both went within hours: the user's Send is
**Complete, per salesperson** — tick five people and send them, or send
everybody not yet sent, and somebody already sent is never sent again. One
button for the month cannot say that, so the send belongs to the per-person
close. `send_commission_to_payroll` stays in the database, unused, until that
step decides whether to call it. Nothing on the page applies a run any more, so
nothing on it takes one back either.

**The per-person close is the send (the unified Payroll, same day).** A
salesperson closed on Comm Cal (`comm_salesperson_closes`) reaches payroll by
trigger (`comm_close_sync_payroll`): their HR › Payroll row takes the standing
closes' commission and turns **Completed**, and the close's bills are released
under the month's run. HR's *Submit to Finance* sends them on in a batch;
reopening a close sets the row back to draft, and is refused once the person
is with Finance (Resubmit on HR › Payroll first). `send_commission_to_payroll`
now raises 23PAY. See CLAUDE.md › THE UNIFIED PAYROLL.

**Two of September's warnings were rules, not gaps**, and no longer stop a month:

- a **department head's** own bills (KRIS, PETER — Revenue Director, never
  ranked, 23DIR) are theirs and earn nothing, by the 2026-09-19 ruling. The
  engine is told who heads the department (`EngineInput.departmentHeadIds`)
  and pays them no component at all — not KPI, Open Bill or margin either; the
  table says *Department head · Own bills earn no commission*;
- **the margin ladder is the BILL's brand** — the brand it was written under,
  the ERP's Branding on the document (`sales_orders.brand_code`), exactly as
  the member app already grouped it (user 2026-09-27: 主体是 Akemi 就跟 Akemi 的
  margin ladder，主体是 Zanotti 就跟 Zanotti 的). An accessory or a bed frame
  is a **rider**: a Dunlopillo pillow given away on an Akemi bill counts its
  cost in that bill's margin, measured on Akemi's ladder; the same pillow on a
  Dunlopillo bill, on Dunlopillo's. Only a bill with no brand of its own (a bed
  frame or an accessory sold alone — 10 September bills) reads its lines, and
  only there can two priced brands be ambiguous; the question is asked only in
  a month that pays margin, because a ladder is all the brand chooses. The
  bill's Brand column shows that one brand.
- **a bill of riders alone is still a brand's** (same day, later). Nothing is
  sold on its own: a bed frame or a pillow is a second bill written at a
  brand's fair, and it follows that fair's brand (user: 在 Akemi 的 fair 那个星期
  卖床架 … if that fair is Akemi, it follows Akemi's margin ladder). When
  NOTHING on the bill names a brand — not its Branding, not one of its lines —
  the ERP's order form asks which brand the bill is for (skippable; the ERP's
  own Branding is not touched; the choices are this portal's four ladders, the
  ERP's `vp.brands`) and the delivery carries it as `vpBrand` (contract §3.5).
  A bill that still has no brand is given one here: Sales orders › right-click ›
  *Brand for the margin* (user: 没有任何 brand 存在的单，可以在这边 allocate) —
  only on such a bill, kept through every ERP re-send, refused for a paid month
  (`revenue_set_order_brand`, `sales_order_brand_picks`). The bill's brand is
  then, in order: the ERP's Branding when it names a brand → the salesperson's
  pick in the ERP → the pick made here → the brand of the fair booth the ERP's
  picker named → the lines (`erp_sync_order_brand`, mig `20260927080000`). Of
  the ten September bills, the two whose fair was picked (both AKEMI) took it at
  once; the other eight are the right-click's.

**Don't count, from a salesperson's page too.** The ledger's per-bill button
was a review draft on the screen (*Exclude*); it is now the real *Don't count
this bill* of §4.10 — the bill leaves the month for good, through every ERP
re-send, with Undo on the notice. *Show not counted* lists that person's bills
taken out by hand, each with *Count again*. Disabled while the month is in
payroll.

Mig `20260927030000`.

## Month-end payroll commission adjustments — 2026-09-11

After Revenue commission is confirmed and before payroll is submitted or paid,
HR or Principal can edit Gross Commission in payroll. The editor shows the
confirmed source, requested gross and signed adjustment, and requires a reason
such as a debit note or dropped sale. Saving uses a dedicated audited adjustment
action, not the ordinary payroll input update.

Gross Commission uses the same inline amount input and row Save button as other
payroll fields. Save opens the adjustment review window with that draft amount;
Cancel leaves the inline draft intact. Header Save also requires that review
before saving an adjusted row. When normal inputs such as Basic change together
with Gross Commission, the reviewed save commits both in one transaction.
A nonzero saved adjustment has a small dot within the existing cell; hover shows
the amount and reason, and clicking opens the paycheck detail. Zero adjustments
have no marker or second line, keeping the grid's existing row and column sizes.

`payroll gross commission = synced Revenue commission + payroll adjustment`.
For a source of RM13,000, entering RM14,000 records +RM1,000; entering RM12,000
records −RM1,000. The source statements, sales, commission rules and upstream
entitlements retain their calculated values. Payroll Balance, Net, CTC and
subsequent PV amounts use the adjusted gross. Basic and its saved statutory
deductions are preserved when only this adjustment changes.

The normal month-end source is already fixed. If Revenue is explicitly reopened
and synced again, the signed adjustment is retained once: a new source of
RM15,000 with +RM1,000 produces RM16,000. An editor opened against older source
or adjustment values must be refreshed before saving. Missing source values
must not be guessed as zero; otherwise a replacement amount could be counted
again on the next sync.

If reopening would temporarily make gross commission negative, payroll retains
its last valid snapshot until the source is synced again. The unconfirmed run
blocks adjustment and payroll submission throughout that transition. Adjustment
history also survives deletion of an orphan draft payroll row after a salesperson
is removed from a reopened calculation.

Revenue calculation pages and each employee's statement show the payroll
adjustment and reason separately from source results. These are staff/month
totals across all Revenue sub-departments, not another earning to add to every
individual sub-department statement. Resetting to the source records a zero
adjustment with a reason; audit history remains.

## Net basic, statutory and commission payments — 2026-09-11 clarification

This clarification replaces the earlier EPF-only split below for newly computed
Revenue payroll. Basic follows the ordinary payroll deduction process. Its
salary PV pays **net basic**. The gross commission funds net basic, employee
contributions/tax, employer contributions, and the remaining commission PV.

```text
actual basic       = basic salary × saved pro-rata ratio, rounded to cents
net basic          = actual basic − EPF EE − SOCSO EE − EIS EE − PCB
employer statutory = EPF ER + SOCSO ER + EIS ER
payroll gross      = gross commission − employer statutory + other earnings − deduction
payroll net        = payroll gross − employee statutory − PCB/WHT − SKBBK
commission balance = payroll net − net basic
```

PCB for this Revenue arrangement uses actual basic less employee EPF, with the
employee's existing category/children lookup. HR can override PCB; that amount
persists through recomputation until Reset to JADUAL. This is the user's payroll
configuration, not a general tax calculation for imported departments.

Example: gross commission RM10,000; basic RM5,000; employee EPF/SOCSO/EIS
RM584.65; PCB RM112.65; employer EPF/SOCSO/EIS RM746.55. Basic salary PV is
RM4,302.70 and commission salary PV is RM4,253.45. Institution PVs separately
pay RM697.30 employee contributions/tax and RM746.55 employer contributions.
All four allocations total RM10,000. Ordinary additional payroll adjustments
remain in the commission portion; negative components stay visible and prevent
submission/payment.

Account 1 retains the existing employee bank fields. Account 2 is optional and
requires a complete bank/account pair. Each basic or commission salary payment
selects its own receiving account. PVs retain the selected bank snapshot; later
profile edits never change an existing voucher. Component coverage prevents
duplicate basic or commission payments, and a payroll row is fully paid only
when all positive components are paid. Historical whole-net vouchers cover the
whole row. Voiding restores only the affected component's availability.

`payout_split_version = 2` identifies this model. Existing imported and finalized
payroll is not recalculated by deployment. Refreshing an open commission draft
adopts the model. The legacy amendment below documents the preceding release.

## Payroll integration — earlier 2026-09-11 amendment

This amendment supersedes the older Apply step and the basic-plus-commission
formula described below. Revenue's **Compute & sync payroll** saves a clean
calculation and synchronizes payroll in one transaction. No separate Revenue
submission is needed. Warnings leave a calculation unsynced; correct them and
recompute. Payroll's existing monthly Finance/funding workflow remains shared.

`commission_amount` is the sum of the person's gross commission across all
applied/locked sub-departments for the month. A new commission payroll row uses
the staff master's basic; subsequent syncs retain the month's edited basic.

```text
basic pay          = basic salary × saved pro-rata ratio (rounded to cents)
commission balance = gross commission − basic pay − EPF employer − EPF employee
gross pay          = gross commission − EPF employer + other earnings − deduction
net pay            = gross pay − employee statutory − tax − SKBBK
```

Basic is funded from commission; employee EPF is counted once. A full commission
person uses basic 0. Existing statutory/tax settings remain the lookup inputs;
SOCSO/EIS, withholding/PCB and other adjustments retain their existing treatment.
Negative commission balances remain visible and block Finance submission until
resolved. Payroll funding includes Revenue CTC; accruals use its registered GL
segment and record withholding in the LHDN payable account alongside PCB, with
a separate description.

Payroll adds a department selector and Basic pay / Commission balance payout
columns; the paycheck and payslip explain the split and link its source
statements. InfoTech import and copying last month never replace Revenue's
commission. Source-linked rows are managed in Commission Calculation; an
unlinked draft placeholder can be deleted from payroll. Reopening
one programme removes only its share and preserves the others; finalized,
funded, vouchered and closed periods cannot be changed by sync.

Migrations `20260913010000` (split/funding) and `20260913020000` (automatic sync)
do not rewrite historical payroll. `commission_balance = NULL` identifies the
legacy formula; recomputing a draft converts it. An old finalized row keeps its
original amounts and display. Deploy the migrations before the application.

Verification: `node tests/revenue-payroll-sql/validate-revenue-payroll-sync.mjs` and
`node tests/revenue-payroll-sql/validate-revenue-payroll.mjs` (isolated PostgreSQL/PGlite),
plus the Revenue payroll helper, accrual and payroll UI Vitest tests.

---

## 1. Problem

Today every payroll row is *imported already-computed* from InfoTech
(`hr_monthly_payroll`, source = `imported`, verbatim per the 2026-06-05 rule).

The **Revenue Department** (dept `186bd9e0…`, segment `revenue_department`,
pool GL `1090`, provisioned 2026-08-24) does not work that way. Its staff are
salespeople with **no basic salary and no statutory allowance** — 100% of their
pay is commission, *derived* from an ERP sales-order export, and taxed by
**Withholding Tax rather than PCB**.

So payroll gains a second **source type**:

| Type | Source of truth | Departments |
|---|---|---|
| `imported` | InfoTech payroll export (verbatim) | HR, Finance, Marketing, IT, Director Office |
| `commission` | ERP sales export → commission engine | Revenue Department |

Commission settles **month to month on the calendar month** — August = 1 Aug
through 31 Aug (Fair: user, 2026-08-31; IR monthly qualification and recurring
group incentive: user, 2026-09-11, §15).

---

## 2. Core architectural decision — do NOT fork payroll

The commission engine is an **upstream feeder**, not a parallel payroll.

```
ERP sales-order export (xlsx)
        │  import (parse → preview → match agents → commit)
        ▼
  sales_orders + sales_order_lines          ← raw facts, immutable per batch
        │
        │  + comm_ranks / comm_item_groups / comm_kpi_items
        │  + comm_kpi_thresholds / comm_open_bill_rules / comm_hierarchy
        │  + sales_order_open_bill_tags     ← 1st/2nd/3rd bill picks
        ▼
  COMMISSION ENGINE  (pure TS, src/lib/commission/engine.ts)
        │
        ▼
  comm_runs → comm_statements → comm_statement_lines   ← every ringgit traceable
        │  + comm_order_releases            ← which orders have been paid
        │
        │  apply_commission_run(period)     [atomic RPC]
        ▼
  hr_monthly_payroll.commission_amount     ← ONE field written
        │
        ▼
  existing trigger: pro-rata → EPF/SOCSO/EIS → tax → gross → net
        │
        ▼
  payroll_runs → funding request → PV → GL   (all untouched)
```

Statutory lookups, payroll runs, funding, accrual JVs, disbursement vouchers,
GL segments and the whole approval chain already work and are audited. The only
genuinely new thing is *how `commission_amount` is arrived at* — plus one
carefully-scoped tax branch (§5).

---

## 3. Org structure — department › sub-department › scheme

The Revenue Department is divided into **sub-departments**, and *each one
calculates differently* (user, 2026-08-31). **Fair** — the roadshow / event
team — is the first, and the components below are **Fair's** ruleset, not the
department's.

```
departments (Revenue Department)
  └── comm_sub_departments (Fair, …)
        └── comm_schemes                  ← knobs + per-component switches
              ├── comm_rank_defs          the ranks: "Rank A · 9%" (the Rank tab)
              ├── comm_ranks              the title ladder: one rung per title, pointing at a rank
              ├── comm_item_groups        which ERP groups are commissionable
              ├── comm_kpi_items          product → flat KPI allowance
              ├── comm_kpi_thresholds     qty ladder → uplift
              ├── comm_open_bill_rules    1st/2nd/3rd bill of the day
              └── comm_hierarchy          who is under who, effective-dated
```

The Rules page gets a **Generate New Sub-Department** action. Creating one
either **clones** an existing sub-department's scheme (every rule row copied,
with `cloned_from_scheme_id` recorded) or starts **blank** for a bespoke ruleset.
Blank means blank (2026-09-10): the new scheme is written with every component
switch OFF and no deposit gate — `lib/commission/scheme-defaults.ts` — so
nothing pays until somebody switches a component on and writes its rules. (The
`comm_schemes` column defaults are all TRUE, for schemes inserted by scripts;
before this a blank sub-department opened on a Scheme rules tab with every box
ticked, as if Fair's had been copied.) Because each component can be switched
off at scheme level (`enable_product_revenue` / `enable_kpi` /
`enable_open_bill` / `enable_override` / `enable_margin_penalty` /
`enable_margin_incentive`), a sub-department that only pays a flat percentage
reuses the same engine instead of getting a bespoke one.

`comm_hierarchy` holds **one position per person per scheme**
(`one_position_per_scheme`, 2026-09-10): a person may be a member of several
sub-departments, each membership with its own title, upline and rank — Lucas
reports to Stanley in Fair and may lead Stanley in IR. The HOME sub-department
(the department's oldest) is **derived from `hr_staff_costs.reports_to` and the
company title by trigger** — one line: who somebody reports to is who earns the
override on their sales, the rank comes from the title (raised, never lowered),
and the app writes only the rank. Every other sub-department's memberships are
the app's own writes (§3.0, Team tab; `docs/db-schema.md` "One line" and
"Memberships").

**The Revenue Director (user, 2026-09-11)** stands above all of it. A title
may *head* its department (`titles.is_department_head`, set under People ›
Roles): it is on no ladder and holds no rank — "Revenue Director 本身不会进入
任何 Rank，也不会出现在该 Department 的 Title Ladder 里面" — and no override
climbs to it. Which director(s) a sub-department reports to is a fact of the
sub-department (`comm_sub_department_directors`, set on the Team tab's
**Reports to** section): Fair reports to Peter and Kris, IR to Peter, so the
whole department reports to a Revenue Director directly — every team leader
and every standalone member is drawn under the director(s) of the
sub-department they are on. That line is DERIVED, never written per person:
two directors do not fit in one `reports_to`, and a new team leader reports
to them the day their tree begins. In the database the commission line stops
below a head: reporting to one leaves `comm_hierarchy.upline_staff_id` null,
so the engine's tree ends at the leader (§4.5). Above the directors sits the
CEO — a later step.

### 3.0 Where it lives in the portal

**Moved 2026-09-01.** Commission was a page under **HR Costing**, beside
Payroll and Payment. The user's correction: *"它其实是 Revenue Department"* — it
is a department with its own teams, not one of HR's monthly chores. It now has
its own group under **Departments**, alongside Director:

```
II. DEPARTMENTS
  ▾ Director
      · Director Salary
      · Director Pool
  ▾ Revenue
      ▾ Fair                ← one entry per sub-department, read from the DB
          · Comm Cal        ← /revenue/fair
          · Staff Hierarchy
          · Rules
      · Product List        ← department-wide, Principal only
  · Claims
```

The group's children are **rows in `comm_sub_departments`**, not constants:
`(portal)/layout.tsx` reads them and hands them to the sidebar and the mobile
More sheet through `NavData` (see `nav-config.ts`). Creating a sub-department
therefore adds a sidebar entry, which is why `createSubDepartment` revalidates
the whole shell.

Each sub-department has **three views**, because each one calculates
differently and there is no meaningful department-level view of a calculation:

| View | Route | What it is |
|---|---|---|
| Comm Cal | `/revenue/<sub>` | the months, and this sub-department's run against each. Titled *Commission Calculation* on the page |
| Staff Hierarchy | `…/hierarchy` | a combined chart of active sibling sub-departments, and the route's **Team** table (`?tab=team`) where a rank is set (§10) |
| Rules | `…/rules` | every rule the engine reads — eight tabs, one section each (`?tab=`, §9) |

They are **children of the sub-department in the sidebar**, not a tab rail on
the page (user, 2026-09-01: "这个其实是进去 subtab 的选择,而不是在这个里面").
Choosing which view of Fair to open is navigation, so it lives where the rest
of the navigation lives; the page itself only ever renders the one view it is.
Fair's own row stays a link — one click still lands on the calculation — and
the chevron beside it folds the three away. The sidebar label is *Comm Cal*
because the full name does not fit the 220px rail three levels in.

The tabs *inside* Rules and Staff Hierarchy (2026-09-05) are a different
thing: sections of one view, not views. Nine tables end to end were a scroll,
not a page, so Rules became eight tabs on the header's rule and the
salespeople table went to sit beside the chart it mirrors (user: "我要把下面
那些分析的 1、2、3、4 全部变成一个 tab tab tab"). `SlidingTabs` on a
`.page-head.tabbed` header, `?tab=` pushed with the browser's own history so
a switch costs no round trip — see DESIGN.md.

The slug is derived from the sub-department's **name** (`Fair` → `fair`), which
is what `uq_sub_department_name` makes unique; `code` is nullable and
unconstrained, so it cannot address a row. `createSubDepartment` refuses a name
that would slug to a reserved static child (`products`) or collide with an
existing one — a shadowed sub-department would be unreachable rather than
broken, and only its creator would ever find out.

### 3.1 The tier ladder (Fair)

| Tier | Rates | Notes |
|---|---|---|
| Revenue Specialist | **5%** → **6%** | 5% **may not recruit**. 6% unlocks recruiting and overriding the 5%s. |
| Team Assistant | **7%** → **8%** | 7% is reached at **300k of group sales** |
| Team Leader | **9%** | |
| Senior Team Leader | **10%** | |

> There is **no 7% Revenue Specialist** — 7% is where Team Assistant begins
> (corrected by the user 2026-08-31).

**Each rung belongs to a title** (2026-09-03). `comm_ranks.title_id` points at
a row of `titles` — the same rows Team → Role & Permission manages — and the
Rules page picks it from a dropdown rather than typing a tier label. The
Revenue Department carries six titles and the live ladder maps 1:1:

| Rung | Title |
|---|---|
| 5% | Revenue Specialist |
| 6% | Senior Revenue Specialist |
| 7% | Team Assistant |
| 8% | Senior Team Assistant |
| 9% | Team Leader |
| 10% | Senior Team Leader |

Several rungs may share a title; a title sits on the ladder where its lowest
rung sits. Nothing reads `titles.sort_order`, and nothing reads the
company-wide `title_levels` rungs (Assistant … Head of Department) either —
those compare titles *across* departments for the People org chart, while the
commission ladder is the one authority on which Revenue title outranks which,
because that is what the rate follows.

**Fair's percentage ranks are lettered from the top by rate** (user 2026-09-05).
IR adds a package rank ordered above percentage ranks; see §15.3. The
following rate-only catalogue history describes Fair:

> Rank 你不用想一个名字 … 它直接变成 Rank A equal to 5% rate 这样。可能从 Rank H
> 以此类推到 Rank A，最高到 SS，这样反推过去，它就是 equal with 它的 rate。

A rung used to be named after its title with the rate stapled on ("Team
Leader - 9%"), which read as if the title and the rank were one thing. They
are not: a Team Leader who misses target is still a Team Leader, paid a rank
down. So nobody names a rung any more. The ladder is lettered from the **top**
— **SS** for the highest rate, then **A, B, C …** downward — and the letter
follows the rate:

| Rank | Rate | Title of the rung |
|---|---|---|
| SS | 10% | Senior Team Leader |
| A | 9% | Team Leader |
| B | 8% | Senior Team Assistant |
| C | 7% | Team Assistant |
| D | 6% | Senior Revenue Specialist |
| E | 5% | Revenue Specialist |

**The rank is a row of its own** (user 2026-09-05 evening, migration
`20260905060000_rank_catalog`):

> 这个 rank 基本上是可选的，rate 是不能选的，因为 rate 绑定了 rank。你帮我加多一个
> rank 的 tab，点进去后我可以配置 rank A 等于多少 rate … title 本身不能用 dropdown
> 选（只有 add new 那边才可以），选好后 title 就是 fixed 的；rank 那边有 dropdown
> option；rate 不能直接改，除非我在 rank 的那个 tab 里去调。

`comm_rank_defs` is the catalogue — one row per (scheme, rate), the **Ranks**
tab (section IX). `comm_ranks` stays the ladder: one rung per title, holding
the gates and `can_recruit`, with `rank_def_id` pointing at the rank it pays.
The rung's `product_rate` / `label` / `sort_order` are trigger-kept copies of
the rank's (`comm_ranks_follow_rank_def` on the way in,
`comm_rank_defs_propagate` pushing a re-rate down), so the engine, the
statements and the hierarchy read exactly what they read before. Letters are
counted over the **catalogue**, so a rank nobody has put a title on yet still
takes its place (add an 11% rank and Senior Team Leader's 10% becomes Rank A).
A rank pays one title (`uq_comm_rank_def`); a rung written with only a rate —
old code, a clone — is matched to the rank at that rate or mints one.

A rung added above shifts every letter down — that is the point, the letters
count from the top. `src/lib/commission/ranks.ts` (15 tests) is the one
place that letters: every page computes from the rates it holds, and
`upsertRank` re-sequences the whole ladder after every write — `sort_order`
10/20/30 … by rate from the bottom, `comm_ranks.label` "Rank SS" / "Rank A"
… from the top — so a rung keyed in at 6.5% lands between 6% and 7%, and the
engine's "one rung up" always means the next rate up. Two rungs on one rate
would be two names for one pay: refused in the action and by
`uq_comm_rank_rate` (migration `20260905010000_rank_letters.sql`, which also
relettered the live ladder). `rank_key` — what a statement snapshots and a
promotion rule points at — is minted from the title's initials and the rate
(`stl_11`) and never carries the letter, so history never moves when the
letters do. The run dashboard and a statement show the letter their key
wears *today*.

### 3.1.1 The title is a ratchet; the rank floats

The user's rule (2026-09-02):

> 如果他曾经 hit 到哪一个 tier level，就 hit 到相应的那个 grade。这个月是 6 月，他的
> title 就变 Team Assistant 了；7 月没 hit 到 target，他的 percentage 就跌回去他之前的
> percent，但是 title 还是 Team Assistant。Title 只会上，不会下。只有 rank 会上还是下，
> 除非那个人是 fixed rank。

So a salesperson carries **two facts that move differently**:

| | Lives in | Up | Down |
|---|---|---|---|
| **Title** | `hr_staff_costs.title_id` (the People page's title) | the month a run is **applied** whose paid rank belongs to a higher title — and a manual placement at such a rank | **never by the engine**; a human demotes on People |
| **Rank %** | `comm_hierarchy.rank_id` = the floor; the month's effective rank on the statement | group sales clear a rung (`variable`) | back to the floor when the target is missed (`variable`); pinned (`fixed`) |

June: a Senior Revenue Specialist on `variable` clears 300k → paid at 7%,
title raised to Team Assistant. July: misses it → paid at 6%, **title stays
Team Assistant**. The floor rank is untouched by either month.

**One rung at a time, and two kinds of gate** (user 2026-09-03, the answer to
Q11):

> 如果他只是单月达到 300k 的话，还是一样不能够跳过限制，他需要连续两个月达到那个
> criteria 才能变成 Senior Revenue Specialist，而不是直接升到 Team Assistant。

A month can lift somebody at most **one rung above their floor**, and only if
*that* rung's gate holds. A rung carries at most one gate:

| Gate | Column on `comm_ranks` | Kind | Today |
|---|---|---|---|
| Group sales this month | `group_sales_threshold` | **monthly** — paid that rung this month, back to the floor next month | 300k → Team Assistant |
| Own sales, N months running | `personal_sales_threshold` × `consecutive_months` | **earned** — the title raised at apply is the record; every later month climbs from that rung | 100k × 2 → Senior Revenue Specialist |

So the 5% Specialist who sells 300k alone is paid 5% (the 300k gate is two
rungs up); two months running of 100k make them Senior and pay 6% in the
second month; only *then* does the 300k gate apply to them. The earlier
months' own revenue comes from those months' runs (`comm_statements.
product_revenue`, deposit-cleared) — an unrun month is unknown, not zero, and
no streak crosses it, so the first month a sub-department runs nobody can pass
a two-month streak.

The earned rung is why a Team Assistant drops to **6%**, not 5%, in July: the
engine's floor is `max(placed rank, the highest streak-gated rung at or below
the title's rung)` in `variable` mode (`earnedFloor`, `titles.ts`). A `fixed`
person is paid exactly the rank a human placed them at. The statement's
`base_rank_key` records the floor actually climbed from, and Rules IX says
"paid from Revenue Specialist - 6% — earned by title" beside a placed rank the
title has lifted.

Mechanics:

- `comm_statements.rank_title_id` snapshots the title of the rank paid;
  `promotes_to_title_id` is the engine's **preview** of the ratchet (the run
  dashboard shows `TITLE → TEAM ASSISTANT ON APPLY`).
- `apply_commission_run` decides afresh from the **live** staff record, raises
  `hr_staff_costs.title_id` (mirroring `designation`, which the payroll export
  reads), and writes one row to **`comm_title_promotions`** per raise. The
  toast reports `N title(s) raised`.
- `reopen_commission_run` takes the money back out of payroll and **does not
  lower the title** — a ratchet only goes one way.
- A manual placement on the Rules page or the org chart at a rank above the
  held title raises it the same way, logged with `run_id = NULL`.
- The People org chart's ladder rule (`hr_staff_respects_ladder`, SQLSTATE
  `23LAD`) can refuse a raise that would stand above the person's
  `reports_to` line on the company ladder. The apply then fails **loudly**,
  naming the person and the line, and the whole month rolls back — commission
  does not quietly step around a reporting line the People chart got wrong.

**"Can recruit" follows the title, not the month's rank** (user 2026-09-03). A
Team Assistant who slips back to 5% for a month keeps the team they built, and
the run must not stall on it. A title may recruit when any rung it carries
may; only somebody with no title yet is judged by the rank they were placed
at. Enforced in three places with one helper (`src/lib/commission/titles.ts`):
the engine's warning, `setPosition`'s guard, and the two pages' upline pickers.

### 3.2 Group sales — what the threshold measures (Fair)

**Group sales = the person's own commissionable revenue + their entire downline
subtree's**, for that month. The user's example:

| | Own | Group |
|---|---:|---:|
| Revenue Specialist | 200,000 | |
| ├─ downline A | 100,000 | |
| └─ downline B | 100,000 | |
| **group total** | | **400,000** → clears 300k → entitled to Team Assistant |

Only revenue that actually passed the deposit gate (§4.1) counts, so the
threshold measures money the company can really recognise.

### 3.3 Fixed vs Variable rate — per salesperson

Once someone reaches Team Assistant, their rate can be set two ways, and each
salesperson is ticked one or the other:

| Mode | The user's words | Behaviour |
|---|---|---|
| **Fixed** | *"flexible — 我自己移去哪一个 title 就是哪一个 title"* | Whatever title a human moves them to is their title. Once promoted from 6% to 7%, the rate **stays at 7%** even in a month whose group sales miss 300k. |
| **Variable** | *"entitled 整个 target scheme"* | Recomputed every month from the scheme's targets: clear 300k this month → 7%; miss it next month → back to 6%. |

Implementation: `comm_hierarchy.rank_id` is the **attained** rank — the whole
story in fixed mode, and the floor a variable person can never drop below.
`comm_ranks.group_sales_threshold` is what a variable person climbs to.
`comm_schemes.default_rate_mode` is the common standard; a person's own
`rate_mode` overrides it. The **title** is a separate fact and only ever goes
up — §3.1.1.

Either way the engine reports `qualifiesForRankKey`, so a **fixed** person who
has just cleared 300k surfaces as *due a promotion* rather than silently staying
put. Promotion itself stays a human action — one click that writes a new
effective-dated hierarchy row.

The effective rate is what everything else uses: product commission, the Open
Bill uplift, and the override differential.

### 3.4 Promotion criteria — recorded; two of them live on the ladder

> **Status: written down; the engine reads the ladder, not this table.** The
> user's instruction (2026-08-31): *"这个本身先不需要 set goal，等之后 fixed 的
> 时候我再重新写进去，担心根据 restrictions 会有不同的算法。不过可以先写下来。"*
> They live in `comm_promotion_rules` with `is_enforced = FALSE`. The gates the
> engine actually applies are the two on `comm_ranks` (§3.1.1): the 300k
> group-sales rung to Team Assistant, and — since 2026-09-03 — the 100k × 2
> months personal-sales streak to Senior Revenue Specialist. Rules VIII marks
> a line `LIVE · LADDER GATE` when it matches one of those columns.

Criteria sharing an `alternative_group` are **ANDed**; different groups are
**ORed**. That models the 7% → 8% rule exactly.

| From → To | Criteria |
|---|---|
| **5% → 6%** | **Personal sales ≥ 100k for two consecutive months.** ← live since 2026-09-03 (`personal_sales_threshold` × `consecutive_months` on rs_6). At 5% you cannot hold a team, so it can only be personal. |
| **6% → 7%** | **Group sales ≥ 300k.** ← live (`group_sales_threshold` on ta_7) |
| **7% → 8%** | **Any one of:** (a) group sales ≥ 500k **and** 10 KPI items per head — a team of 5 needs 50 in total; (b) group sales ≥ 500k **and** margin at Tier 1; (c) group sales ≥ **700k** on its own, whatever the KPI and margin |
| **8% → 9%** | **All three, compulsory:** group sales ≥ 700k **and** margin Tier 1 **and** 10 KPI items per head |
| **9% → 10%** | Not yet specified — the user's "Tier 3" rules are still to come |

`kpi_items_per_pax` needs a head-count of the person's team, and the margin
tier needs the cost feed (Q1); neither is wired, which is why the 7% → 8% and
8% → 9% steps stay recorded only. The consecutive-months machinery now
exists: a streak reads the earlier months' runs (§3.1.1).

---

## 4. The commission components (Fair)

Computed for one salesperson `S` in one calendar month `P`.

### 4.0 Line classification

Every `sales_order_lines` row is classified at **compute time** (not import
time, so re-configuring KPI items or item groups re-computes cleanly):

1. **Commissionable** — `item_group` is marked commissionable.
2. **Excluded** — `item_group` is marked non-commissionable.
3. **Unknown group** — not in `comm_item_groups` at all → treated as **not**
   commissionable **and raises a run warning**. A new ERP group can never
   silently start or stop paying.

A KPI item is no longer a kind of line (2026-09-27): it is found on the BILL —
a SKU on one of its lines, or a special printed on its bed frame or sofa — and
its amount comes off the bill's commissionable sales (§4.3).

Item-group policy (user, 2026-08-31):

| Group | Commissionable | July 2026 revenue |
|---|---|---:|
| MATTRESS | ✅ | 2,326,517.00 |
| SOFA | ✅ | 436,455.00 |
| BEDFRAME | ✅ | 63,602.00 |
| ACC (accessories) | ✅ | 3,133.30 |
| DINING | ✅ | 2,000.00 |
| **TRANS** (transport charges) | ❌ | 27,444.00 |
| **OTHER** (disposal, misc) | ❌ | 2,210.00 |

> `PR(S)` = **product revenue** = Σ `line_amount` over S's *commissionable,
> deposit-cleared* lines, less the KPI items those bills carry (§4.3). July's
> commissionable base is **RM2,831,707.30** of RM2,861,361.30 booked —
> RM29,654.00 dropped.

### 4.1 The deposit gate

**An order pays no commission until the customer has deposited the configured
share of the order total.** At a 50% threshold, a 10,000 order needs 5,000 in
before any of it counts (user, 2026-08-31).

- The gate measures against the ERP **header total** — what the customer was
  actually invoiced — not the commissionable subset. A 10,000 + 500 transport
  order needs 5,250.
- It withholds the **whole** order: product commission, its KPI allowances and
  its Open Bill bonus all wait together.
- Nothing is lost. An order under the threshold in July simply pays in the month
  its deposit clears, tagged `carried from 2026-07` on the statement line.
- `comm_order_releases` (UNIQUE on `order_no`) is what makes that safe: an order
  can only ever be paid once, no matter how many times the file is re-imported.
- The run dashboard shows `deferredRevenue` per person and a list of shortfalls,
  so collections know exactly what to chase.

`comm_schemes.deposit_threshold_pct` is per sub-department; `NULL` disables it.

### 4.2 C1 — Product revenue commission

```
C1 = PR(S) × effectiveRate(S)
```

### 4.3 C2 — KPI items (Rules › KPI items; 2026-09-27, on Rules since 2026-10-08)

A KPI item is a **SKU** from the SKU Master (a pillow, a protector) or a
**special** from Maintenance — a bed frame's *HB Straight*, a sofa's *Wooden
Arm*: not a product but a choice printed on the bed frame's or the sofa's own
line — with ONE amount, per sub-department. When a bill carries one, **that
amount comes off the bill's commissionable sales and is paid flat as KPI**
(user 2026-09-27, "Flat KPI allowance"):

```
RM 10,000 bill with HB Straight at RM 200, rate 7%
  main   9,800 × 7% = 686.00      its margin judged on 9,800
  KPI    RM 200 flat               + the monthly quantity bonus below

KPIqty  = Σ qty                   over the KPI items S's bills carry
KPIbase = Σ (qty × kpi_amount)    e.g. HB Straight → RM 200, a pillow → RM 50
bonus%  = highest comm_kpi_thresholds rung whose min_qty ≤ KPIqty  (else 0)
C2      = KPIbase × (1 + bonus%)
PR(S)   = Σ over bills (commissionable sales − that bill's KPIbase)
```

The brief's worked example: 10 × RM50 = RM500, +20% on top = **RM600**. ✅

**Found, not typed** (`lib/commission/kpi.ts` `orderKpiHits`; its SQL twin
`comm_kpi_hits`, which the month page and the member app read): a SKU by its
product code, per unit; a special among the specials a BEDFRAME or SOFA line
carries (`raw.variants`, else the ERP's `description2` grammar
`SPECIAL: a + b`), its exact spelling first, else without a trailing "(…)",
and only in its own category. A **bed frame** special counts per bed frame
(the line's qty); a **sofa** special **once per bill** — the ERP prints it on
every module. Hand-typed AutoCount-era text ("HEADBOARD DO STRAIGHT") parses to
nothing and is not found.

**A fabric series (2026-10-29, mig `20261030010000`)** — user: *"kpi item can
selected with fabric series as well. for sofa and bedframe"* — is a third kind,
a bed frame's (`bedframe_fabric_series`) or a sofa's (`sofa_fabric_series`),
each its own item and amount: a series on the ERP's fabric list
(`erp_fabrics.series`: PC151, KS, BO315). Found by the fabric the line carries
(`variants.fabricCode`, else the first word of `description2` — the fabric the
costing reads its tier from) looked up on that list, code trimmed and in any
case (`lineKpiFactsOf` / `indexFabricSeries`; SQL the same join). A **bed
frame**'s series counts per bed frame; a **sofa**'s **once per sofa set**
(*"Sofa 每组算一次"*): the bill's pieces of one model — the code before the
first '-' — in that series, as many sets as its fewest pieces, so two PC151
sofas on one bill are two and ×2 everywhere is two; a return takes them back,
an exchange of a piece is none. A fabric keyed TBC carries no series; when the
ERP saves the order again with its fabric, the order comes back whole and the
month — worked out live — finds it. Named `PC151 · Sofa fabric` /
`PC151 · Bed frame fabric` (stored as the item's `product_name`), since one
series may be both pools' item. The calculator's cart names no fabric, so a
quote finds none.

```
RM 4,000 bill: 8030 1A+CNR+1A in PC151-01, 9058 2A in PC151-18; sofa PC151 at RM 50
  two sets → KPI 2 × 50 = RM 100     main 3,900 at the rate
```

**Only when the bill's sales cover them** (`coverKpi`). A RM 0.00 exchange
that still prints the sofa's specials sold no add-on: it pays no KPI and keeps
its sales, nothing off. Not a run warning — every warning blocks Apply.

The ERP cannot say what an add-on is worth — a bed frame line is RM 0.00 on
most bills, its value folded into the mattress — so the amount is the
Principal's figure, not the line's. (Before 2026-09-27 a KPI SKU's own LINE
left the sales; on a free pillow the two are the same.) The calculator takes
the same amount off a quote before it judges the margin, and says so.

Items are **dated**: an added item starts today; a new amount — or a removal —
of an item begun before today closes it yesterday and opens today's
(`catalogue_save_kpi_items`, one transaction), so a month already run keeps the
amount it was run at; the run reads the list as at the month's end. Modelled
as a ladder, not a single threshold, so a `Tier 2` can be added later without a
schema change.

**Set on Rules since 2026-10-08** (user: *"rules 这里是用来算薪水的 … product
list 是拿来 set costing 的"*). The Product List's *Add-on / KPI Items* tab is
gone; the items, their amounts and the threshold ladder are ONE tab, Rules ›
**KPI items** (section XI, the last of the rail), set by Principal and HR like
every rule (`revenue/kpi-actions.ts` → the same writer). The user was asked
whether the threshold should become per item (*Cable RM 30, 10 cables → +RM 20
each*) and kept the ladder as it is: every KPI unit of the month together,
a % on the whole KPI amount — 12 cables at RM 30 with Tier 1 (10 · 20%) pay
RM 360 + 20% = RM 432. How a bill is found to carry an item is unchanged.

### 4.4 C3 — Open Bill (1st / 2nd / 3rd bill of the event day) — gone 2026-10-31

*Gone: see the Open Bill amendment at the top. What follows is what it was.*

Rewards writing consecutive bills during a 3-day event. HR/Principal picks which
of a salesperson's orders is that **day's** 1st, 2nd or 3rd bill.

```
for each tagged order O of S with rank r:
    OPR(O) = commissionable, non-KPI revenue of O
    C3 += OPR(O) × effectiveRate(S) × billPct(r)      billPct = 50% / 40% / 30%
```

Per the brief: *"10,000 at 7% — compute the 7% first, then add 50%"* → 700
commission + **350 bonus** = 1,050 on that order; at 5% it is 500 + 250. It
follows the person's **current** rate — so a variable-rate salesperson who
cleared 300k this month gets the bigger bonus too — and it is **additive**: the
tagged order still earns its normal C1.

### 4.5 C4 — Hierarchy override

Classic **differential roll-up**: each person earns their own rate on their own
volume; each upline earns the difference between their rate and the highest rate
already paid below them.

```
paid = effectiveRate(D)
for A in ancestors(D), nearest first:
    diff = max(0, effectiveRate(A) - paid)
    if diff > 0: credit A with  diff × PR(D)
    paid = max(paid, effectiveRate(A))
```

Worked example — a full chain, downline sells RM10,000:

| Person | Rate | Earns | Why |
|---|---|---:|---|
| Revenue Specialist | 5% | 500 | own |
| Team Assistant | 7% | 200 | 7 − 5 |
| Team Leader | 9% | 200 | 9 − 7 |
| Senior Team Leader | 10% | 100 | 10 − 9 |
| | | **1,000** | never more than the top rate (10%) |

Two equal rates compress to zero automatically, which is exactly the brief's
*"reaching 6% lets you override the 5%s"*.

The chain stops below the **Revenue Director** (2026-09-11): the Team Leader
reports to the director on both charts, but the director holds no rank and is
never a `comm_hierarchy` row, so the roll-up ends at the top of the leader's
tree and nothing reaches the director — "该 Hierarchy 仅用于 reporting，不用于
commission overriding". `comm_sync_position` writes a null upline for anybody
whose `reports_to` heads the department (§3).

### 4.6 Margin — the per-bill penalty and the monthly incentive

Margin thresholds follow the **brand** (user, 2026-08-31): Akemi, Zanotti,
Ergotex. What counts as a good margin differs — Akemi's incentive Tier 1 is
36% where Zanotti's is 33% — so each brand carries its own ladder in
`comm_margin_bands`. **A single sales order never crosses brands**, so brand is
an order-level fact; the engine warns if an imported bill's lines ever
disagree. Ergotex's ladder is deliberately empty for now and gets set in
Settings.

The user's worked ladder, for one brand:

| Band | Margin | Effect |
|---|---:|---|
| Incentive Tier 2 | 43% | a **further RM1,500** — RM2,500 in total |
| Incentive Tier 1 | 36% | **RM1,000** |
| Standard | 33% | reference label only |
| Low | 30% | reference label only |
| Below Tier 1 | 27% | that **bill's** commission **× 0.50** |
| Below Tier 2 | 25% | **× 0.25** |
| Below Tier 3 | 24% | **× 0** |

Read the incentive rungs as **"margin ≥ this"**, stacking up the ladder, and
the penalty rungs as **"margin ≤ this"**, most severe match winning. That
reproduces the brief's numbers exactly:

```
28% → no band matches                         → no penalty
27% → below tier 1                            → × 0.50
26% → below tier 1                            → × 0.50
25% → tier 1 and tier 2 match, tier 2 is worse → × 0.25
24% → all three match, tier 3 is worst         → × 0
38% → incentive tier 1                         → RM1,000
44% → tier 1 and tier 2                        → RM1,000 + RM1,500
```

**How margin is computed.** Goods only:

```
marginRevenue = Σ lineAmount   over lines in commissionable item groups
marginCost    = Σ costAmount   over the same lines
marginPct     = (marginRevenue − marginCost) / marginRevenue
```

Transport and disposal are excluded — they are pass-through service charges and
are not commissionable either. **Free bundled KPI items ARE included**: a
giveaway pillow has real cost and no revenue, which is exactly how giving them
away is supposed to hurt the margin.

**The Revenue Team cost basis (2026-09-12).** `marginCost` is not the cost as
keyed: every line's cost is first divided by the scheme's
`comm_schemes.revenue_cost_divisor` (Fair **0.7** — "cost / 0.7 = revenue fair
department team cost"). RM 1,000 of supplier cost is judged as RM 1,428.57.
The member calculator (`lib/member/calculator.ts`), the members' order
margins in the snapshot RPCs and the engine (`marginBase`) all divide by the
same figure, so a salesperson's "36% margin" at the fair is the 36% the run
pays on. Set on Product List › Costing Setting (Rules › Scheme rules
carried it too until 2026-10-11 — see below); 1 keeps the cost as keyed. A hand-keyed
`manual_margin_pct` is already a team-basis margin and is not divided again.

**A SKU's own ratio (2026-09-27).** "部分 SKU 它的除法 rate 不一样，比如可能是除以
0.6": `comm_cost_ratios` (per scheme and SKU, matched on the line's product
code, which the row keeps beside the SKU id) divides that SKU's lines by its
own ratio instead — in the engine (`costDivisorFor`, per line), the month page,
the member facts and the calculator alike. Both figures are set on Product
List › Costing Setting, per sub-department, and nowhere else; saving a SKU
the ERP renamed follows it to its new code. A new sub-department that follows
another copies its ratio and its SKUs' ratios.

**One place for the cost basis (2026-10-11).** Rules › Scheme rules showed
the scheme's ratio as well (*Revenue Team cost basis* under Defaults), and
its Save wrote back whatever its form had loaded — 1 when blank — over what
Costing Setting had set. The user: "如果这边再有的话系统会乱掉，不知道要跟哪个".
The row is gone and `updateScheme` never writes `revenue_cost_divisor`;
Costing Setting is its one editor.

The price that reaches a threshold *t* is **cost ÷ (1 − t)**, never
cost × (1 + t): 33% on RM 1,000 of team cost is RM 1,492.54, 67% is
RM 3,030.30 (user 2026-09-12). `nextPrice` in the calculator is that division,
rounded up to the cent.

**Riders and the brand of a bill (2026-09-12).** Bed frames and accessories
carry **no brand** in `comm_products` (`brand_code` NULL): they ride any cart
or bill, their cost counts in the one margin, and the mattress or sofa decides
which brand's ladder judges it. In the engine a brand-less line never enters
`byBrand`, so it never decides the bill's brand; in the calculator a cart must
hold at most one branded product family, riders aside. Sofas are all
**Zanotti** (the house brand, as the ERP labels them) and are costed the ERP
way — per module, from `comm_products.cost_grid` at the cart's chosen seat
height and fabric tier (PRICE_1 / PRICE_2 / PRICE_3, shown as Tier 1 / 2 / 3),
summed over the modules; `unit_cost` is the flat fallback for everything else.

**What the penalty scales.** The bill's own product commission, its Open Bill
bonus, **and every upline's override on it** (user decision 2026-08-31). It is
implemented as a *penalty-weighted revenue*: each bill contributes
`revenue × multiplier` to the base an upline overrides on, so a halved bill is
halved for everyone in the chain and the "never more than the top rate"
invariant survives.

| | 10,000 bill at 26% margin, × 0.5 |
|---|---:|
| Revenue Specialist 5% | 250 |
| Team Assistant 7% (override) | 100 |
| Team Leader 9% (override) | 100 |
| Senior Team Leader 10% (override) | 50 |
| **total** | **500** = 10% of 5,000 |

It does **not** scale the flat KPI allowance — that is paid for moving the item,
not for the margin.

~~It does not reduce group sales, which is a sales figure used for promotion.~~
**Since 2026-11-07 it does** (the user: *"只要是 drop com 的情况也是一样的 …
原本 1 万块的 total sales order 也只是算 5,000 块的 sales。当然 commission 还是一样算 1 万块的
50%"*; asked where, *"连升级业绩也打折"*): a bill's sales count at the
multiplier its commission is paid at — its holder's personal sales, the group
sales up the line, the rung a variable rate resolves and a promotion's figures
(`Statement.productRevenue`, Pass A), and the Revenue app's sales, target and
Arena (`member_order_facts`, mig `20261107235500`). A bill with no margin yet,
a department head's own bill, and every bill while the penalty is switched off
count whole, as their commission is paid whole.

### 4.6.1 The incentive is per brand, and every brand must clear the tier

*Per-bill* for the penalty, *monthly* for the incentive — and the monthly
figure is computed **brand by brand**. A salesperson is entitled to a tier only
when **every brand they sold that month** clears it (user, 2026-08-31):

> Three weekends selling one brand at Tier 2, and a fourth weekend selling
> another brand below Tier 2 → **the month is not a Tier 2 month.**

Formally, the entitled tiers are the **intersection** of what each brand's own
monthly margin clears, and the amounts stack across that intersection.

| Akemi (T1 36%, T2 43%) | Zanotti (T1 33%, T2 40%) | Entitled | Paid |
|---|---|---|---:|
| 45% → T1, T2 | 35% → T1 | T1 | **1,000** |
| 45% → T1, T2 | 41% → T1, T2 | T1, T2 | **2,500** |
| 45% → T1, T2 | 30% → nothing | — | **0** |

Anything that makes one brand unjudgeable — no cost data, or
sales carrying no brand at all — (a brand with no incentive tier has not started
and is passed over, 2027-01-01: Zanotti) — **blocks the whole
incentive and says why**, rather than quietly paying on the brands that happen
to be judgeable. `comm_statement_brand_margins` stores the per-brand breakdown
so the salesperson can see which brand capped them.

> ⛔ **This cannot run yet.** The ERP sales-order export has **no cost column**,
> so margin is unknowable from the data we have. The engine takes cost per line
> as an input, skips the penalty when it is missing, and raises a run warning
> naming how many orders were affected — deliberately loud, because silently
> paying full commission on a bad-margin bill is the failure mode to avoid. See
> §12 Q1.

### 4.7 Total

```
commission_amount(S, P) = C1 + C2 + C3 + C4 + margin incentive
```

Rounding: every statement **line** is rounded to 2dp and every subtotal is the
sum of its rounded lines, so `Σ lines === total` holds exactly.
`comm_statements` carries a CHECK that makes a component/total drift impossible
to store.

### 4.8 Upsales — recorded by HR (2026-09-24; the form went 2026-09-27)

> **2026-09-27:** the hand-typed form below is gone (user: 所有的 order 都只会从
> ERP 那边抽过来，这边不需要自己调动 — the one thing adjusted in the portal is
> whether a bill counts at all, §4.10). Every drop and upsell now comes from the
> ERP feed (§4.9). The rows typed in — August's claim form among them — stay,
> and still count in their month; the rules in this section still apply to them.

A customer adds to an order they placed earlier: a protector at the next fair,
a second mattress, a bedframe upgrade. The first sale's commission was paid
long ago, so **only the added amount earns** (user 2026-09-24: 跟着 upsells 的
amount 来算 commission，因为 before that 那个 sales 的 commission 已经算去了).

The ERP cannot say what was added. It has no upsale concept. Of August's eleven
claim-form upsales, two are their own priced line on the old document, five
are folded into an existing price and invisible, three old numbers are not in
the ERP at all, and one raised a new bill. The old documents all came over from
AutoCount on 2026-08-28, so nothing dates the change. **HR records each upsale
on the month page's Upsales tab** (`comm_upsales`, user's choice): who sold it,
the amount added, the day, the fair, and the paper bill it was added to.

The rules, read off the August claim form:

| | |
|---|---|
| C1 | the salesperson's own rate × the amount, like their own sales |
| C4 | counts toward the upline's override — Yuny's override base (RM 158,554) and Louis's (RM 66,144) are their claim totals **with** their upsales |
| Month | the month it is recorded under; HR records it once paid, so **no deposit gate** |
| Not a bill | no Open Bill rank, no KPI, not in any margin (no cost), never released, never carried |

The run reads a month's rows and hands each to the engine as a one-line order
flagged `upsale` (`lib/commission/upsales.ts`). Its statement line reads
`UPSALE HC5315 · 2026-08-29` and has no `source_order_id`, because that column
is a foreign key to sales orders. The table refuses changes in a month whose
run has paid (23RUN), like every other input of a run. Mig `20260924060000`.

### 4.9 Drops, and the drops and upsells the ERP finds (2026-09-26)

A **drop** is an upsale the other way: the customer takes something off a bill
whose commission was already paid (HC13911, 16,888 → 14,800 on 18 August). HR
typed it positive on the same tab (*Upsales & drops*, gone 2026-09-27); it is
stored negative and takes back the seller's own commission **and** the upline's override —
`computeOverrides` rolls a negative base up like a positive one. Payroll cannot
pay a negative commission (`hr_monthly_payroll.amounts_non_negative`), so a
month whose drops outweigh somebody's pay is a run warning: pay the drop in a
month their sales cover it.

**The portal pays from a month.** `comm_cutovers` names the first month a
sub-department's runs pay (Fair: September 2026 — June to August were paid from
the claim forms, user 2026-09-26: VP 从九月开始付). Earlier months are settled
by hand: never carried into a run, closed to the ERP feed for good, and counted
in their own month by the member app.

**The ERP finds them itself.** It has no drop or upsell of its own — every
save re-sends the whole document. When a delivery is held for a settled bill
(a closed month, a month before the cutover, or a bill a run paid),
`erp_sync_note_adjustment` takes the delivery's commissionable amount minus
what was settled — the run's release, else the hand-worked row under the same
paper number, else the bill as its closed month froze it, plus every answered
drop or upsell on it — and keeps **one pending row per document**, updated as
the ERP keeps saving and removed if the ERP returns to the settled figure. The
month page lists them (*Drops and upsells the ERP found* — the workbench's
*Drops & upsells* tab since 2026-09-30, a panel above the month's cards
before): **Pay in {month}**
confirms it into that month; **Not a change** lets the ERP's figure stand so
the next change is measured from it; **Undo** puts back only the latest answer
on a bill — listed under the panel's *Paid in {month}* since 2026-09-27, when
the Upsales tab that used to hold it went. Runs read confirmed rows only. Transport and every other
non-commissionable line never count. Mig `20260926020000`.

### 4.10 A bill that does not count — taken out by hand (2026-09-27)

Until now a bill could leave the commission only the ERP's way (cancelled, a
draft, on hold, deleted) or for a whole person (`comm_ignored_agents`, "not our
salesperson"). **Right-click a bill on Sales orders → *Don't count this bill*
takes that one bill out** (user 2026-09-27: 按右键 no count this sales order,
so it will not calculate in this month's commission).

| | |
|---|---|
| What it does | a `sales_order_exclusions` row makes the bill `cancelled` with `excluded_reason = 'manual'` — out of the month's sales, own and group sales, override, KPI, Open Bill, margin incentive, carry-forward, the member app and the double-claim check, exactly like an ERP cancellation |
| Survives | every ERP re-send, a replay and a fair-calendar move — applied by trigger (`sales_orders_manual_exclusion`), because the ingest rewrites `cancelled` from the ERP's status on every save; a held re-send of a settled bill sees 0 in it (`erp_sync_note_adjustment`), so no false upsell |
| Precedence | `ignored_agent` > `manual` > the ERP's own status |
| Open Bill | in a month that pays it, the pick leaves with the bill and is remembered; the day is renumbered so the next bill moves up; *Count this bill again* puts the pick back unless somebody claimed the rank by hand. In a month that does not pay Open Bill the (inert) pick stays |
| Undo | *Count this bill again* — back to the ERP's verdict, or in for a file import |
| Refused | a month whose run has paid (23RUN); a bill already out for another reason (23EXC) |

`revenue_exclude_order` / `revenue_include_order` own the write, one
transaction each. Payroll follows when the bill's salesperson is sent; a
month already in payroll refuses the write. Mig `20260927020000`.

The same right-click is on a salesperson's ledger on Comm Cal's month —
Personal, Overriding and Below deposit — and on the month's Below deposit tab
(user 2026-09-27: "right click 这个 order，然后选择它不算 commission"). A bill
carried in from an earlier month is refused by THAT month's lock, and the menu
says so before anybody tries. The ledger's own per-bill button does the same
since the same day (it was *Exclude*, a review draft that changed nothing —
user: 真正 don't count): *Don't count*, answered on the same notice with the
same Undo; *Show not counted* lists that person's bills taken out by hand.

### 4.11 Pay lines — what HR adds to a salesperson's month (2026-09-27)

Commission is not all of a salesperson's pay. **The pencil on *Salary
calculation · current preview*, under their ledger on Comm Cal, adds lines to
the month** (user 2026-09-27: 他可能有一个 special claim，我就选 special claim，
然后 key in 金额。这个就是 edit 他的 payroll、add 他的 salary 的地方).

| Kind | What it does to the pay |
|---|---|
| Special claim · Allowance · Incentive | EARNINGS — added to gross in full: never pro-rated, outside the statutory wage (no EPF / SOCSO / EIS), like the non-statutory allowance. Revenue PCB is read on the basic alone, so they never move it; a withholding-tax salesperson pays the rate on them with the rest of gross. Being gross, they are in the CTC the payroll run asks Finance to fund, and they are paid in the salary PV's commission-balance line |
| Deduction | off TAKE-HOME pay only, like SKBBK — gross, statutory and tax untouched |

Each line has an optional description, which is what the payslip prints
(*Special claim · Petrol, Penang fair*). They belong to the person and the
month, not to a sub-department: a person in Fair and IR sees the same lines on
both pages.

| | |
|---|---|
| The fact | `revenue_pay_lines` (person, month, kind, description, amount, version) |
| In payroll | `hr_monthly_payroll.pay_line_earnings` / `pay_line_deductions` — DERIVED: both payroll triggers re-read them from the lines on every compute of a Revenue row, and a CHECK holds them at 0 on every other row. A row made after the lines (Create Period, the run's sync) picks them up; saving lines moves an existing draft row through the totals trigger alone, so the saved statutory figures stand |
| The writer | `revenue_save_pay_lines` — the person's whole month at once, in one transaction with the payroll row; before and after to `access_log` |
| Refused | anybody but Principal / HR; a month `assert_commission_payroll_open` refuses (payroll submitted, funding or a voucher raised, the period locked); a person not on the Revenue payroll, or whose row is not a draft Revenue row; an editor opened on lines somebody has since changed (the `id:version` it opened no longer matches) |
| Preview | `lib/revenue-pay.ts` adds them the way the triggers do; the rules and the editor's arithmetic are `lib/revenue-pay-lines.ts` |
| Shown | the salary preview (earnings above *Gross pay*, deductions after the tax), the payslip's walk to net pay, a *PAY LINES* chip on the pay board, HR's paycheck window and printable payslip (read-only there) |

A month whose lines can no longer change keeps the pencil, dimmed; pressing it
says why. Mig `20260927060000`.

---

### 4.11 Closing a salesperson's month — their commission, locked (2026-09-27)

Comm Cal works the month out live every time it opens. **Closing** a
salesperson keeps their figure as it stood when somebody checked it and said
"done" (user 2026-09-27: 我 15 号按 complete close 时，他们全部人的 commission
就会被 lock 住。后续怎么接 payroll 那边，我后面再接着写).

| | |
|---|---|
| Where | the month's **Total Sales Orders** list — a tick beside every name, a bar above: *Close N ticked*, *Close the N still open* / *Close all N*, *Reopen N*, "12 of 30 closed · RM … locked", and "September 2026 is closed — all 30 salespeople" once nobody is left; and a salesperson's **ledger** — *Close NAME* and *Close & next →* in the walnut header |
| Asks first | closing or reopening several; one person from their own ledger does not |
| What is locked | the figure on screen, computed again on the SERVER from the month as saved (the run the page replays, no draft) and refused if it differs from what the page showed — nobody is closed then |
| While closed | their row shows the closed figures with a **Closed** tag; the live month may move (an ERP re-save, a cost, a downline's late bill) — then the tag reads *Closed · moved since*, the row adds *Live now RM …*, the bar names who moved, and the ledger lists which bills and which downlines' overrides moved. The closed figure stands until somebody reopens |
| Refused while closed | a confirmed upsale or drop in that month (trigger `comm_upsales_closed_month`, 23CLS — it is paid in its own month, so it would be paid nowhere; pending ERP rows are never refused); an Open Bill pick, share, *Don't count this bill* / *Count again* or keyed margin on one of their bills (the actions, `assertBillsNotClosed` — the ERP receiver writes those tables too and must never be refused). The ledger's bill menu and the Open Bill tickboxes say so before anybody tries |
| Not closable | a month settled before the portal pays (`comm_cutovers`, 23CLS); a month with no effective ranks; a page holding a draft (exclusions, unsaved picks, previews) |
| Reopen | stamps the close as history; the live figure counts again; closing again writes a new row |

`comm_salesperson_closes` keeps what the **payroll step** will need, so it can
be built from the closes instead of a fresh calculation: the engine statement
in `save_commission_run`'s own element shape, the bills it releases, holds and
cuts for margin, the row as shown (`summary`, versioned JSON) and the ids of
the person's own bills. **The payroll step came the same day** (the unified
Payroll): a close IS the salesperson's Complete — trigger
`comm_close_sync_payroll` sets their HR › Payroll row's commission to the
standing closes' total, marks it Completed and releases the close's bills
under the month's run; a reopen sets the row back to draft and is refused
once they are with Finance. `lib/commission/closes.ts`, `close-actions.ts`,
`_lib/salesperson-closes.ts`, mig `20260927040000`.

**Bills paid on but priced RM 0 (2026-09-27).** A bill whose goods the ERP
prices at RM 0 while the customer has paid earns nothing — the engine pays on
what a bill is priced at. September had four: three came over from AutoCount
at RM 0 on the 7 Sep cutover, one (HC-SO-2609-114) was confirmed in the ERP
with its prices never keyed. The user chose a reminder over a block in the
ERP: the month lists them above the salespeople (*N bills are paid but priced
RM 0 in the ERP*), the row carries a tag, the ledger a banner and a note on
the bill, the bulk close strip names whose, and one person's Close asks
before locking. Filling the price in the ERP re-sends the bill and the month
updates by itself. Goods = lines in groups the scheme pays on; a free
replacement (RM 0, nothing paid) and a service-only order are not these.
`lib/commission/unpriced.ts`.

**Why a close can move (and what it means).** An override depends on the
downline's bills, and group sales on the whole tree: close KAR JUN, and a bill
MELVIN keys later still moves her live override. Closing everybody at once
(*Close all*) locks one consistent picture; closing one by one is safe as long
as *moved since* is read before payroll.

### 4.12 Revenue Director pay (2026-09-27)

2026-09-11 put the Revenue Director above the ladder (no rung, no rank, no
membership, no override) and 2026-09-19 left their own bills earning nothing.
The user, 2026-09-27, keeps the no-override and changes the pay: "他可以有
downline，他可以 recruit，但是他没有 overriding，只有自己的 basic；如果自己有做
sales，就只拿自己的 rate 罢了" and "they have fix pay amount … One is a fixed
amount. The other is a threshold … if the total sales order revenue reaches a
threshold of 2 million, then that triggers an incentive." Asked, the user
settled: the fixed amount is their base commission; the threshold reads the
sub-department's Commissionable value; own bills pay the rate only; amounts are
per director.

| | |
|---|---|
| Own bills | at the rank of the Revenue Director's rung on the sub-department's Title ladder — that rate × their product revenue, deposit gate applied, and NOTHING else: no KPI allowance, Open Bill bonus, margin penalty or incentive. No rung = no rate (the 2026-09-19 rule) |
| The rung | offered on the Title ladder as *Revenue Director · heads the department*; it takes no group target or streak (nobody climbs into it — a rung without a gate cannot be reached, `gateHolds`), no group package, and always recruits (`comm_ranks_director_rung`, 23DIR). No member may be placed at it (`comm_hierarchy_not_director_rung`) and the director still holds no membership |
| Override | none, ever: the commission line stops below a head (`comm_sync_position`), so no downline's volume reaches them |
| Fixed amount | Rules › Directors, per director and scheme (`comm_director_pay.fixed_amount`): into their commission every month — their base commission; the Revenue payroll carves the basic out of it, as it does anybody's |
| Incentive | `incentive_amount`, paid in a month whose Commissionable value — Comm Cal's card, every live bill of the month — reaches `sales_threshold` (half a sen of rounding never decides it). One helper reads that figure for the card, the engine and the close the server recomputes: `monthCommissionableValue` (`lib/commission/director-pay.ts`) |
| Statement | lines `director_fixed` / `director_incentive`; `Statement.directorFixed` / `directorIncentive` inside `totalCommission`; the ledger shows them as a monthly amount (`monthlyDirectorPay`) and explains them above the director's bills |
| Payroll | a director is closed on Comm Cal like anybody, and the close carries the total to HR › Payroll |

A director of two sub-departments (PETER: Fair and IR) is paid by each
sub-department's own row; their commission in payroll is the sum of their
closes. Mig `20260927075000`.

### 4.13 A shared bill — shared from its right-click (2026-09-30)

Two people often close one customer together at a fair, and the ERP puts one
name on the bill. `sales_order_shares` (2026-09-24, mig `20260924010000`) has
always let HR say who else holds a part; since 2026-09-30 it is done where the
bills are read (user 2026-09-30: 右 click 加多一个 option 是 share 单 — 选 share
给哪一个 sales agent，然后多少 percent … 按 Anthony 进去的时候能看到这个 order，
上面会写明这是谁的单).

| | |
|---|---|
| Where | *Share this bill…* on a bill's right-click (or ⋯): a salesperson's ledger on Comm Cal — Personal, Overriding, Below deposit — the month's Below deposit tab, and Sales orders (beside *Share…* under the name) |
| The form | **Share with** — the sub-department's team (`loadShareTeam`), never the owner; somebody closed this month cannot be picked. **Their part** — 50% to start, a holder's own part when they already hold one, else half of what the owner still keeps. Save; *Cancel share with …* gives a part back — in the panel, and since 2026-10-12 a line of the menu itself, one per holder, on every ledger the bill sits on (the user: "at adrian side press cancel share to anthony, then anthony side will dont have share") |
| The money | unchanged since 2026-09-24: the owner keeps 1 − Σ(shares); each part is the bill scaled down — lines, cost, total, paid — so it passes the deposit gate and lands in the margin band exactly as the whole bill does; it is paid at its holder's own rate and climbs its holder's own upline line; one release per bill, in the owner's name |
| Both ledgers | every part carries `SalesOrder.share` (the owner and every holder's part, stamped by `splitOrdersByShares`; the engine never reads it). The other holder's ledger lists their part with *From ADRIAN's bill* under the number; the owner's says *Shared with ANTHONY*; the **Sales person** column names both with their parts, and Sales value reads *50% of RM X* |
| Refused | a paid month (23RUN, trigger); shares leaving the owner nothing or naming the owner (23SHR, trigger); a bill anybody paid on it has closed (`assertBillsNotClosed`); a NEW holder whose own month is closed from the bill's month on (`assertStaffNotClosed` — their locked figure would silently stop matching their ledger); somebody off the sub-department's team (the run would pay nobody) |
| Undo | the notice's *Undo* puts the part back as it was — no part, or the part it had |

`shareOrder` / `unshareOrder` answer with the bill's holders as they now stand
(`BillShareResult`, `lib/commission/bill-share.ts`); the menu's form, its
checks and its words are that file's. No migration.

**A salesperson's share request takes effect on its colleague's Accept**
(2026-11-07, mig `20261107235500`; the user: *"其实不需要 HR approval … accept
了之后，这张单就正常了 … 所以它的 trail 只有两个"*): the checks HR's Approve made run on
the Accept, the shares are written then, and HR is told (*"生效时通知 HR"*) —
each half is paid at its holder's own rate, so a share to a colleague on a
higher rate pays more, and HR's *Cancel share* is the check after the fact.

### 4.14 Possible double claims — and why each one is there (2026-09-30)

**The check** (2026-09-26, `revenue_possible_double_claims`): a paper number
(`sales_orders.bill_ref` — the first number in the ERP's Ref No., else the
order's own; the Ref No. is `customer_so_no`, else `ref` since 2026-10-03,
§4.15) on more than one bill a run could pay or already paid. A
"Checked — separate sales" answer covers exactly the bills it was given for; a
new bill under the number asks again.

**The reasons** (user 2026-09-30: 我要你全部都写原因 … 比如它像哪一张单，你就要
写清楚那张单曾经出过什么，把过去的 history 拿出来). The paper number alone
decides nothing, so every group is read against what the portal knows of its
bills (`loadDoubleClaimEvidence`: the ERP document, its lines, every delivery
of it, the drops and upsells found on its paper, run releases, salespeople's
closes, the cutover — existing tables, the viewer's own session) and
`lib/commission/double-claim-reasons.ts` words it:

| Verdict | When | What to do |
|---|---|---|
| **Would pay twice** (`paid_again`) | one bill is already claimed — on a claim form, in a month before the cutover, by an applied run, or inside a salesperson's close — and another is still payable | same sale → *Don't count this bill* on the payable copy; different sale → its Ref No. in the ERP carries the wrong paper number |
| **Same sale twice** (`copy`) | both payable; identical goods and value, or, under one salesperson, two or more of customer / fair / what earns / deposit / items alike and nothing against | take the copy out, unless the customer bought twice |
| **One sale, two documents** (`split`) | opened in the ERP within the hour or numbered one after the other, no goods in common | mark checked — each document earns only on its own lines |
| **Second bill on the paper** (`second_sale`) | the same customer (or none to tell), days apart | an add-on should earn only what was added; a separate purchase → mark checked |
| **Settled — nothing to pay** (`settled`) | every bill in a month already claimed | nothing to pay or take back |
| **Same number only** (`number_only`) | nothing else to go on | open both |

Every group says, in words: which bill is claimed and how; how the payable
one arrived (an ERP document opened N days after its fair closed, say); what
the bills share and where they part — salesperson, customer, fair, the venue
written on the bill, items, sales value, the part that earns (transport never
does, and a difference made only of it is named), the deposit, when the ERP
opened each; then the bills side by side with a Match column, and each bill's
history — opened in the ERP, drafts, became a sale, saved again, held, moved
between months and why, drops and upsells found, where it stands. A claim-form
row carries neither customer nor items; the reasons say so rather than guess.

**Where.** The month's *Double claims* tab (`?view=claims`), with *Drops &
upsells* beside it (`?view=changes`) — both panels sat above the month's cards
until 2026-09-30. The months list links its *N possible double claims* to the
tab; a bill opened from it leads back with *← Double claims*. No migration.

On 2026-09-30 September's eight read: HC11025 — SHAWN's July bill (placed in
July by hand) keyed again on 28 Sep, same customer, same four items, RM 2,500
paid in full; HC11357 / HC11568 / HC13927 / HC8971 / HC8977 — ETHAN's August
claim-form bills keyed into the ERP on 28 Sep with the same deposits (HC11568's
extra RM 1,056 is transport); HC13241 — MELVIN's two documents three minutes
apart with nothing in common; PG10457 — SHAWN's customer ROY again twenty days
later at another fair, nothing paid yet.

### 4.15 The paper beside the document — Ref No. (2026-10-03)

**Two numbers per sale.** At a fair the customer signs a handwritten bill —
HC13369. Days later the back office keys it into the ERP as a sales order with
a number of its own — HC-SO-2609-400 — and types the paper's number into the
order's **Ref No.** A bill in the portal is the ERP's document (its number
links, sorts and pays); the Ref No. is how a bill is checked back against the
paper, and the paper number in it is what §4.14 matches on (user: follow erp
sales order number, but with reference hc123123 (which is paper sales order
number)).

**Which field.** The ERP keeps two: its order forms write *Ref No.* into
`customer_so_no` (an order the ERP opened itself has `ref` NULL — every one
since 2026-09-08); `ref` holds AutoCount's copy on the orders brought over,
equal to `customer_so_no` on all but a handful. `sales_order_ref_no(header)` is
THE Ref No.: `customer_so_no`, else `ref` — the form's field first, because an
edit lands there and leaves an old `ref` behind (the ERP's own header shows
`ref` first, and so the old number, on such an order). `ref` second because one
comment in the ERP still calls `customer_so_no` transitional; if the ERP ever
wrote `ref` instead, a check reading `customer_so_no` alone would match nothing
and Double claims would go quiet without a word. `sales_orders.bill_ref` reads
it (changed in place, PG 17 `SET EXPRESSION`; not one of 1,116 bills moved),
and so does `erp_sync_note_adjustment`, which reads `bill_ref` now rather than
working the paper out again.

| Where | What it shows |
|---|---|
| **Ref No.** column | the first optional column after *Sales order* — All bills, a salesperson's Personal / Overriding / Below deposit, the month's Below deposit and Open Bill tabs, *Not counted*; the Ref No. as typed (`ref_no`). A cell naming several papers ("HC11589+HC12443": the customer's other paper after this one's own) adds *Checked as HC11589*. The search boxes find a bill by it |
| Cannot be checked | `paper_no` NULL: an ERP document with no Ref No. (*No Ref No. in the ERP*) or one that names no paper — "-", "ZNT", "6760" (*Not a paper number*). Said on the row, and listed on the Double claims tab as *N bills of {month} cannot be checked* (live, worth something: the bills the check could pay) |
| The bill's page | its header leads with *Ref HC13369* |
| A bill worked out by hand | its own number is its paper (August's claim-form rows) |

`ref_no(sales_orders)` / `paper_no(sales_orders)` are computed fields (PostgREST
selects them by name); `revenue_month_orders` returns both. Mig
`20261003170000`. On 2026-10-03 September had 15 ERP bills the check could not
read — 12 with no Ref No. at all, and "-", "ZNT", "6760" — 9 of them live and
worth something.

### 4.16 Sales exhibition — one brand at one fair (2026-10-03)

**What an exhibition is** (user 2026-10-03): 这个 venue 本身其实应该换成 sales
exhibition … 我做 Akemi，然后在哪个 venue（比如 Mid Valley）、什么 organizer
（比如 Big Home）、什么日期 … 同一个日期里，可能会在同一个 venue、同一个
organizer，但是是不同的 brand（比如 Dunlopillo）。所以其实我是看 brand 来区分
那一场 exhibition 的 result. An exhibition is a **brand at a fair** — the ERP's own
grain (one `public.projects` row per brand booth: MVEC SOUTHKEY 18–20 Sep MLE is
projects 344 + 345) and the Arena's (it ranks the team by brand). The month's tab
was *Sales by venue*, one row per FAIR, which folded a fair's booths together.

**The rule** (`salesByExhibition`, `lib/exhibitions.ts`):

| Part | Read from |
|---|---|
| The fair — venue, days, organiser | the bill's `fair_event_id`, the ERP's pick (§14, `erp_sync_fair`). A bill no fair claims falls back to its canonical place and reads *Not linked* |
| The brand | 1. the **booth** the salesperson picked when opening the bill in the ERP (`raw.fair.brand`, while the bill's fair IS that pick — `fair_source = 'erp'` — and the project is not cancelled), as the portal's code (`DUNLOPILLO` → `DUNLOP`, the twin of `erp_sync_brand_code`); 2. else the bill's own `sales_orders.brand_code` — its goods, or the brand the salesperson named in the ERP for goods that name none (a bed frame alone); 3. else *No brand* |

The booth wins over the goods (user 2026-10-03): 如果有一些单本身选了那一场
venue、organizer，还有 event 是 Akemi，但是他开的 order 可能是在 Akemi 的 booth
那边卖 Dunlopillo 的枕头 … 其实还是会落在他选的那个 venue、那个 fair 那一边.
So a Dunlopillo pillow sold at the Akemi booth is the Akemi exhibition's, and
September's six Akemi bills written on the Sunway Carnival Dunlopillo project are
Dunlopillo's (five of them typed KLCC or AEON NILAI — if that pick is wrong, it is
fixed in the ERP). Only the grouping follows the booth: the margin ladder, the
ledger's *Brand* column and the Arena's brand ranking still read `brand_code`.
`exhibitionBrandOf` in `lib/exhibitions.ts`; the booth is read beside each bill's
fair by `_lib/order-fairs.ts`.

Every live bill sits in exactly one row, matched or not, so the tab adds up to the
*Total sales value* card. A row's venue opens exactly its bills on All bills:
`?fair=<id>&brand=<code>` (a fair is matched on its own, whatever venue its bills
typed), `?venue=<place>&fair=none&brand=…` for a place no fair claims, and
`brand=none` for bills with no brand. `?view=venue` still opens the tab. No
migration.

September 2026 on 2026-10-03: 31 venue rows became 50 exhibitions — AKEMI 24,
ZANOTTI 13, DUNLOP 2, ERGOTEX 2, no brand 9 — still 357 bills and RM 1,981,717.60.
PENANG WATERFRONT 25–27 Sep MLE, for one, is ZANOTTI RM 139,804 (28 bills) +
AKEMI RM 105,470 (19) + one bill with no brand; SUNWAY CARNIVAL 25–29 Sep is
DUNLOP RM 140,208 (29) + ZANOTTI RM 64,614 (11) + AKEMI RM 4,588 (1, placed by
the calendar from its venue, no booth).

**The Arena ranks booth by booth too** (2026-10-03, `member_arena_booth_history`).
Its *Championship & Fair results* ranked each FAIR with every booth together; now
each booth is ranked on its own, however few people worked it (user: 人少也算),
and a seller's figure is what they sold at that booth — 100k at the Akemi booth of
the Big Home fair at Mid Valley, never with the 10k written elsewhere that week.

- **Every bill is on a board.** A booth's board holds everything written there —
  the bills picked at it, bills with no pick from sellers who worked it that week,
  and (ten old bills on 2026-10-03, RM 45,876) the fair's no-brand board for bills
  nothing names a brand for. The boards add up to the old whole-fair totals.
- **Ranked everywhere, points once a week** (user: 一个人在一周里，只可以在一个
  地方参与第一、第二、第三、第四、第五名的排名 — then: 他应该是要上榜 … 你照样
  上榜，只是你上榜了没有拿到积分 … 就是能算积分的只有一个 — then: 30 千本身在
  那个 booth 的排行榜上可能是第三名，所以还是会显示第三名 … 依然会显示属于那个
  名次，而不是直接不算名次). A seller is ranked on every board they sold at, like
  anybody, and those behind them move down. The one place a week that earns points
  (`scoring`) is at the booth of the brand they pick for that week in *My brand
  weeks* — one dropdown per fair weekend (the Monday–Sunday week a fair opens in,
  named by its Friday; September 2026 has four, October five), stored in
  `member_arena_brand_weeks.picks` (`member_arena_save_brand_week_picks`) — at the
  fair with the most bills for it. Every other place shows *No points*
  (`offWeekOrders` / `offWeekSales`). Medal counts and the Highest Fair Record
  read scoring places only.
- **A week closes seven days after its fair** (user: 在这一边我建议加一道锁，就是
  在结束之后的一个星期 … 7 号是最后一天，那就从 7 号开始多给 7 天时间让他们去填，
  没有填就 closing 了): `member_arena_week_closes_on` = the last day of that
  week's fairs + 7 (a week with no fair: its Sunday + 7). September 2026's weeks
  closed on 13, 20 and 27 September and 6 October (Sunway Carnival ran to the
  29th). The member's own save refuses to change a closed week.
- **A week nobody picked** counts the brand the seller opened the most bills for
  that week (开最多单的那个 brand), then the most sales: *Unconfirmed* while the
  week is open, *Auto-located* once it closes — and the board shows which. On
  2026-10-03 none of the 32 Revenue sellers had a member login, so every finish
  started that way; the guess matched the ERP's booth attendance lists except for
  two people (Penang 25–27 Sep: LAWRENCE is on the Akemi list but wrote as many
  bills at Zanotti; Sunway Carnival: PEI FEN).
- **After it closes, only the ERP or the back office changes it** (除非是 ERP 那边
  改，或者是后台这边改): the ERP by changing which booth the bills were picked at;
  the back office in two places, both any week, closed ones too — the Principal's
  view of one member, where *Member brand weeks* is an editor
  (`member_principal_save_brand_week_picks`, mig `20261003190000`), and, for HR,
  **People › Member services › Brand weeks**: a department's month on one grid,
  every member and every week, each cell saying what is stored (*Picked*,
  *Unconfirmed · AKEMI*, *Auto-located · AKEMI*, *No bills*) and the booths the
  member wrote at that week with their bills, the one that earns the points marked;
  one Save for every member changed. Whoever reviews member requests may use it
  (`member_is_manager('member_requests_manage')`: HR and the Principal) —
  `member_admin_brand_weeks` / `member_admin_save_brand_weeks`, mig
  `20261003210000`. Every save now records who made it
  (`member_arena_brand_weeks.updated_by`), and the grid says *Saved 3 Oct · HR
  Manager* or *by the member*.
- **A bill with no ERP booth pick** (before the fair picker, or a fair placed by a
  person or the calendar) counts at its seller's booth that week.
- **Highest Fair Record** is the best single scoring booth.
- **Since 2026-10-12 nobody picks a brand week: it comes from the ERP** (user:
  "our sales is no more needed to select brand week … their work location is
  fixed by Houzs ERP side"; "1 layer is use track by erp houzs, if fail, then go
  with auto detect, same engine with previous one"). The booth that scores is the
  one the ERP's PMS *Sales Attending* lists the seller at for that weekend (two
  booths → the one with the most of their bills); a weekend it lists them nowhere
  falls to the guess above. The lock, *Unconfirmed*, the member's and both back
  offices' saves are gone; My brand weeks and HR's grid only show it. Mirrored
  through `POST /api/erp/v1/sales-attending` (`docs/erp-sync/contract.md` §11),
  migs `20261012140000` / `20261012150000`; the decision in full:
  `.claude/rules/revenue/revenue-app.md` › BRAND WEEKS COME FROM THE ERP.

On 2026-10-03 data: 38 fairs became 66 booth boards (7 of them no-brand); RM
4,331,895 on the old boards = the same RM 4,331,895 on the booth boards, of which
RM 4,179,185 earns points and RM 152,710 (29 bills) is ranked with no points;
nobody scores twice in a week. Penang 25–27 Sep: Akemi — JAMES SEOW 27,888 · LUCAS
23,949 · KAR JUN 21,476; Zanotti — WEI PIN 52,006 · ANTHONY 25,606 · ADRIAN
24,188 … with LUCAS 6th, SALLY 7th and JAMES SEOW 8th there, no points
(mig `20261003200000`; the ranking itself is `lib/member/arena-history.ts`).

### 4.17 A bed frame's options — charged, not costed (2026-10-05)

The user, deciding how the member Quote sells a bed frame (2026-10-04): its
divan, leg and gap show ONE "FOC" choice plus the options that carry a charge —
*"如果是 free、没有填任何价钱的话，那边就会变成 FOC。除非我有填特定的尺寸，比如 16 寸需要
100 块，这样它就会出现 FOC 跟 16 寸"* — and that charge *"本身不会算进 margin 里面，而是算
commission amount 来的 … 跟 KPI item 也不一样 … 只会给普通 commission"*. Total height the
same (2026-10-05: *"没 set 的话就没有，有 set 的话就和其他的一样不算 margin 但是有给 normal
comm"*); specials stay as they were.

- **What a charge is.** A bed frame's divan height, leg height, gap or total
  height priced on Product List › Maintenance above zero (the column reads
  *Charge (RM)* there; 0 or blank = FOC). It is the customer's price for the
  option, paid on top of the selling price. A bed frame's specials, and a sofa's
  leg height and specials, were still a COST surcharge (*Surcharge (RM)*) until
  2026-10-06 — now charges too (§4.18). A sofa's seat size carries no price
  (CHECKs on `catalogue_option_prices`).
- **On a sales line.** `option_charge_amount` = qty × Σ the line's divan, leg,
  gap and total height charges, read from its `raw.variants` / `description2` like every option
  (`catalogue_line_option_charge`), filled where the cost is: on every line that
  lands and by Recost — a hand-costed line too, a charge being a price.
- **In the money.** The bill's commissionable sales keep the charge — the rate is
  paid on it like the rest of the bill, and the override climbs on it. Its
  margin does not see it on either side: the margin revenue is main sales −
  charges, and the cost never had the option in it. Never a KPI item.
  RM 10,000 bill with a 6" leg at RM 100 and RM 6,000 of team cost: rate paid on
  10,000; margin (9,900 − 6,000) ÷ 9,900 = 39.4%.
- **On the Quote.** Each bed frame line carries its own build: FOC, or an option
  turned ON for that model on Product List › Modular that Maintenance charges and
  the ERP still allows (`MemberCatalogueModel.charges`, mig `20261005020000` —
  user: *"要确保 modular 那一边，选择 Turn ON 的他才会出现在 calculate 的 option。如果没有，
  他就不会出现"*). ON + charged = "+ RM x"; ON without a charge = FOC; not ON =
  never offered, exactly as a SKU or model that is not ON never is. One frame
  built two ways is two lines. The keypad is the selling price; *Bed frame
  options · not in margin + RM x* and *Customer pays* sit under the margin, like
  KPI items.

Readers that take it off the margin: the engine's `marginBase`,
`revenue_month_orders` (`margin_revenue`; `commissionable` unchanged),
`member_order_facts` (`goods_revenue`; `revenue` unchanged), the bill page.
Comm Cal's *Commissionable value* card and the director incentive threshold read
`commissionable`, never the margin revenue. On 2026-10-05 nothing carried a
price, so every cost, margin and commission stayed what it was — Fair August
RM 193,427.45 and September RM 160,629.60, person by person, before = after
(mig `20261005010000`).

### 4.18 Every option price is a charge — a sofa's once per sofa (2026-10-06)

Told that a bed frame's specials and a sofa's leg height and specials were still
a cost, the user: *"我要那些价钱是不会算进 margin 的，加 100 就一定 default calculator
100"*; asked how a sofa of three pieces is charged: *"整组 sofa 只加一次"*; and a bed
frame's specials: *"一样改成向客户加收"*.

- **Every priced pool is a charge.** Whatever Product List › Maintenance prices —
  a bed frame's divan, leg, gap, total height and specials; a sofa's leg height
  and specials — is what the customer pays on top: out of the margin on both
  sides, in the commissionable sales, never KPI (§4.17's rule, for all of them).
  No option adds to a line's cost any more (`catalogue_line_surcharge` answers
  0), and no price is negative (CHECK `catalogue_option_prices_charge_not_negative`
  on every pool — the ERP's "No Side Panel −RM 40" can no longer be keyed).
- **A bed frame, per frame.** `option_charge_amount` = qty × (its divan, leg, gap,
  total height and each distinct special), on its own line as it lands
  (`catalogue_line_option_charge` → `catalogue_line_charge`, 7 arguments).
- **A sofa, once per sofa.** The ERP writes one line per module, so a sofa line is
  charged nothing as it lands; at commit, beside the combos
  (`sales_order_lines_apply_combos` → `catalogue_apply_sofa_charges`), an
  order's sofa lines are grouped by base model — the combos' grouping, one sofa a
  model — every distinct leg height and special any piece names is charged once,
  times the sets: the smallest line quantity (2A-LHF ×2 + CNR ×2 + 2A-RHF ×2 is two
  sofas; ×1 / ×2 / ×1 is one sofa with two middle pieces). The set's total is
  spread over its lines in proportion to their sales, the rounding to the dearest
  (`cost_detail.charges` + `charge_set`); Recost does the same. RM 8,338 for a
  five-piece 8030 with Nylon Fabric at RM 50: RM 50 once, not RM 250.
- **On the Quote.** A sofa's *Leg height* is offered as a bed frame's heights are:
  FOC plus the legs turned ON on Modular that Maintenance charges (*Once per sofa ·
  not in margin*). A special — a sofa's or a bed frame's — is offered only when
  Maintenance charges it, a chip with its "+ RM x" (user, the same day: *"if there
  is no price written in Maintenance, then just don't show it, just show the one
  have price"*): turned ON with no price, it is not on the Quote, and the server
  refuses it on a bed frame (`frameBuildError`). Step 2 and the customer quote
  say *Option charges*; the calculator's twin is `sofaSetCharges`
  (lib/catalogue/pricing.ts) — the cart's one sofa build on every piece of a model.
  A bill from the ERP is another matter: an unpriced special on it is simply free.
- **One reader.** The snapshot and the quote both read the models through
  `catalogueModelsOf` (lib/member/priced-catalogue.ts), which kept only a bed
  frame's height charges until the same day — so the live sofa sheet never showed
  its *Leg height* row (5030's 5" at RM 200 was priced and invisible). It keeps
  each kind's charges now: a bed frame's heights and specials, a sofa's leg and
  specials. The server charged correctly throughout (it prices from the pools).
- **Nothing moved.** `catalogue_option_prices` was empty on 2026-10-06: a dry run
  re-priced every line since August (5,177) with no cost or charge moving. With
  test prices (sofa 6" leg RM 100, Nylon Fabric RM 50, bed frame HYDRAULIC RM 300)
  September would have charged 7 bed frame lines and 42 of its 95 sofa bills,
  RM 2,200 in all — rolled back. Mig `20261006050000`.

### 4.19 Rows from another month — said, coloured, never moved (2026-10-12)

The user, on a salesperson's ledger: *"if the commission is pay in current month,
but the bill is come from another month, i need the bar show different colour …
then add a column status (show the reason — top up deposit, drop sales)"*; of
upsells and drops: *"will not calculate back to … original order or current order
month margin. it is a isolated order"*; of *Bills of another month's fair*: *"may
remove, cause those orders will auto detect and add on the current month table"*;
and of a late key-in: *"will go in the table as well … this is use for calculate
sales for revenue view arena purpose. but commission, it will jump to the same
month, then show up with different colour. if hr know this order is non calculation
with comm, they will right click"*.

- **Records follow the sale; commission the month still open.** A bill sits in
  the month the ERP puts it in — its fair day's month when the ERP names the day
  (§14, mig `20261006140000`), else the day it was keyed — and that month's sales,
  the Revenue app and the Arena count it there. Its commission is paid by that
  month while it is open for the salesperson, else by the first month still open
  (§8.3, `carry.ts`). Nothing moves a bill between months any more: the month
  page's *Bills of another month's fair* (`FairMovesPanel`, *Move the N
  confirmed*) is gone.
- **Status.** A ledger's first column after the bill (`lib/commission/row-origin.ts`):
  *Top up deposit* — a bill of an earlier month its month's close held for the
  deposit (`deferred_orders`); *Late key-in* — an earlier month's bill its close
  did not have (it came in after), or a bill of this month sold at an earlier
  month's fair (`saleMonthOf` ← `raw.fair.fairDate`, else the fair's month);
  *Early key-in*; *Upsell* / *Drop sales* — the month of the bill it changed;
  *Below deposit* — carried, still held, not paid here; *After close* — this
  month's bill its salesperson's close did not take, paid next month. Every row
  this month PAYS for another month's sale wears the other-month wash; the chip
  says which kind. All bills says the same of a late key-in.
- **Upsells and drops are isolated.** An upsale line was always outside every
  margin (`inGoodsScope`): it moves neither its bill's margin — the settled bill is
  frozen, the ERP's re-send held — nor the month's margin, penalty or incentive.
  Each is a row of the seller's Personal table and the upline's Overriding; its
  number opens the bill it changed; the salary preview lists each under *Current
  commission* as an add or a deduction by sales order; the bill's page lists what
  the ERP changed on it after it was settled.
- **HR decides.** A late key-in already paid by hand (a claim form) is right-clicked
  *Don't count this bill* (§4.10); the double-claim check (§4.14) flags one on
  another bill's paper.
- **A late key-in of a paid or closed month lands in a month still open**
  (2026-10-12, mig `20261012200000`; the user, shown the choice: "can go for b").
  A NEW document whose sale month's run is applied — or which is closed to the
  feed, by hand or before the cutover — used to be HELD: in no month's table, the
  Revenue app or the Arena, paid to nobody. It now lands in the first month still
  open from the month it was keyed in (its order date's; never its sale month or
  before, never past the office's own month): *Late key-in · Sep 2026 fair*, the
  other-month wash, that month's sales and rate. Already paid by hand → Double
  claims (*Would pay twice*) → *Don't count*. No month open → held, as before. A
  bill already in the portal keeps its month on every re-send. Until 2026-10-12
  no such document had arrived (every held delivery was a re-send); after
  September's commission is applied, every September-fair bill keyed late would
  have been.
- **An old bill topped up is the collector's** (2026-11-07, mig
  `20261107200000`; the user, of ZNT4813 — Junie's bill of 10 Mar 2026, RM 800 of
  RM 6,000 paid, Junie gone, Shawn collected RM 3,200 on 2 Nov: *"如果那个 order
  之前 below depo，but 离职了 shawn 帮忙 handle 这样就是有 com"* — *"bc that time
  below depo is without comm out"*; asked how: built in, only the person who
  collected the top-up, back-pay only bills that were below their deposit before,
  each ERP document on its own). A document dated before the feed window (§14)
  was settled by hand in its month and never came in. One whose salesperson has
  LEFT (the ERP's `salesperson.active` false), still under Rules' deposit when the
  portal started paying (the payments dated before the cutover month, §8.3) and
  topped up past it since by a payment dated in or after that month, comes in now
  (`erp_sync_old_bill`): on whoever COLLECTED that payment (its `collected_by`,
  matched by ERP id, still working here) — nobody recorded, or nobody the portal
  pays, and it is nobody's, said on the payroll bar, for HR to *Move to another
  salesperson*; in the first month still open from that payment's — not paid, not
  closed to the feed, not one its collector is closed in (with no collector, not
  one anybody is), never past the office's own month; none → held. Never on the
  departed salesperson, nor on whoever their name is matched to; the ERP's
  salesperson stays on the bill. Status *Top up deposit · Mar 2026 bill · Junie*.
  Once in it is an ordinary bill: it keeps its month, its re-sends are written
  (never removed by the window), a change after its commission was given is a
  drop or an upsell, Move / Share / *Don't count* work on it. Not one: an active
  salesperson's, one at its deposit before (ZNT4813's linked PG10672 — RM 4,200
  of RM 14,000, exactly 30%), one not topped up far enough, a cancelled one —
  skipped as before, the feed's log saying why.
- **…and pays them commission only** (2026-11-07, the same evening; asked what
  such a bill counts in, the user: *"is go with b, not a"*; of the Revenue app:
  *"i want can view, then mention no count in sales target (arena)"*). The
  holder is paid their rate on everything on it that earns, KPI items included,
  cut by its own margin's penalty band as any bill is (*"need follow the margin
  as well"*; a director's, like their own bills, uncut) — one line, *… · old
  bill, commission only*; it waits on its deposit like any bill and is released
  once paid (`SalesOrder.commissionOnly`, set by `toEngineInput` for an ERP bill
  dated before the feed window in a month from it on). It is none of the revenue
  anything else is measured on: no rung, no group sales, no override to the
  upline, not the month's margin or its incentive, no KPI item or threshold, not
  the directors' threshold. It is LISTED — the
  ledger, All bills (*Top up deposit · Mar 2026 bill · Junie · commission
  only*), My income, the Revenue app's bills (*Commission only · Not in sales ·
  target · Arena*) — and left out of every sales figure: the month's cards and
  exhibitions, All bills' sales value, the salesperson row, the app's sales,
  target, KPI, margins and the Arena (`sales_order_old_bill()`, mig
  `20261107230000`).

### 4.20 A bill moved to another salesperson — from its right-click (2026-10-12)

The ERP names who sold a bill (its salesperson, through `comm_agent_aliases`).
The portal could take a bill out (§4.10) or give a part of it away (§4.13), never
say *this bill is ANTHONY's*; a bill keyed under the wrong name was fixed in the
ERP or not at all, because every re-send wrote the name back. The user: *"together
with rightclick … can select move this order to other sales person"*.

| | |
|---|---|
| Where | *Move to another salesperson…* on a bill's right-click (or ⋯): a salesperson's ledger on Comm Cal — Personal, Overriding, Below deposit — the month's Below deposit tab, and All bills. Not on an upsell or a drop (no bill) |
| The form | **Move to** — the sub-department's team (`loadShareTeam`), never whoever has it; somebody closed this month cannot be picked. **Why** — optional, kept with the move. On a moved bill, *Give it back to ADRIAN* |
| What it is | one row of `sales_order_reassignments` (mig `20261012170000`) per moved bill, and `sales_orders.staff_id` IS its person — so it is their sales, paid at their rate, climbing their upline's override, on their ledger and in their Revenue app, exactly as if the ERP had named them. Nothing in the engine reads the row |
| Kept | the trigger `sales_orders_reassigned` (BEFORE UPDATE OF staff_id, DEFINER) puts the row's person back whenever anybody writes the bill's salesperson — the live receiver re-sending it (it rewrites `staff_id` from the alias on every save), a replay, an agent matched on Data source |
| Undone | moving it to the salesperson the ERP names — or the notice's *Undo* — takes the row off, and the bill goes back to the alias's person (by the ERP's salesperson id, else by agent name, else whoever had it) |
| Shares and Open Bill | the new holder's share of it goes (they hold all of it now; other holders keep theirs) — remembered on the move (`share_taken_*`, mig `20261012190000`) and theirs again when the bill leaves them: moved back, undone or moved on, so the end never depends on the way (ADRIAN 50 · ANTHONY 50 → ANTHONY → LUCAS = LUCAS 50 · ANTHONY 50) and an Undo is an undo; not given back to nobody, nor where the shares held meanwhile leave no room (the notice says so). Its Open Bill pick goes — it ranked the old salesperson's day — remembered on the row and put back on the move back while the rank is free (a suggestion gives way, a hand pick does not) |
| Refused | a paid month (23RUN, the table's trigger and `revenue_move_order`); a bill that does not count (23EXC — count it again first); a bill anybody paid on it has closed (`billsClosedReason`); a NEW holder closed this month (`staffClosedReason`); somebody off the sub-department's team (`offTeamReason`) |
| Months | only the holder changes. The bill stays in its month with its Status (§4.19); a drop or an upsell found on it later goes to whoever its run paid (`erp_sync_note_adjustment`) |

`moveOrder` (`run-actions.ts`, gate `revenue.edit` on the month page) answers
`{ ok: true, result } | { ok: false, reason }` (`BillMoveAnswer`,
`lib/commission/bill-move.ts`, which also holds the menu's row, the form's check
and every word the notice says). `revenue_move_order` is SECURITY INVOKER: the
mover's own row policies — HR's and the Principal's, with the `needs_action_*`
checks asking `revenue.edit` — answer every write. PGlite:
`tests/member-sql/validate-bill-move.mjs` (39 checks — a move, a re-send, an agent
match, a move on, the move back, a bill nobody was matched to, the Open Bill pick
and the share — taken, given back on an undo, a move on and the move back, kept
out where there is no room or nobody — and the database's refusals; the closes
and the team are the Server Action's).

### 4.21 The Tally — what Houzs pays beside what we pay, month by month (2026-11-12)

The same bill is paid on two sides, by two rules. **Houzs pays Houzs Venture
once the bill's payments reach its deposit** — in the month of its SO date, or
the month the deposit was reached when that is later (the ERP's Event
Commission, *by SO date*) — and only for an order with a fair. **Houzs Venture
pays the salesperson in the month whose close released the bill** (§4.11) — its
own month, the month its deposit was topped up, or the next month still open
when it came in after its salesperson's close. A bill sold at a fair on 8 Nov
and keyed on 1 Dec is November's to its salesperson and December's to Houzs:
Houzs Venture has paid out a month before it is paid. The user: *"我需要有一个 tab
能 list 出来：House entry 那边跟着 Sales Order creation date 去 payout；我 payout to
Sales Person 是跟着 fair date 去 payout；然后我要对出中间的那个 gap，要不然可能就会漏掉钱
for houzs venture tank cash flow"*; and, of the first version, which went by the
two dates alone: *"need with the real commission payout, for those below depo,
houzs will not pay to venture as well"*.

| | |
|---|---|
| Where | Comm Cal's front page, the tab **Tally** beside **Months** (`/revenue/<sub>?tab=tally`). Read-only; the page's own gates |
| Houzs's month | the later of the month of `order_date` (the ERP's `so_date`) and the month the bill's payments reached its deposit — the first day their running total reaches the ERP's total × Rules' deposit (`comm_schemes.deposit_threshold_pct`). None while it is under its deposit; none for an order the ERP names no fair on |
| Our month | the month of the close that released it (`comm_order_releases`). Not released: a month before the portal paid is its own, settled by hand; a bill under its deposit has none; any other bill waits for its salesperson's close and is counted — as *open* — in the first month from its own in which they are not closed |
| Paid by neither | a bill under its deposit on both sides: in no total and no gap, listed where it was sold |
| The amount | one on both sides, so the gap is the calendar's alone: **Sales** = the bill's lines in a commissionable group (§4.0 — the goods the ERP pays its rate on; KPI items' amounts are not taken off it); **Bill to HC** = Sales × the brand's Bill to HC % (Rules › Brands & margin bands), the brand read as the month's export reads it — own scheme, else the Ref No. prefix, else the bill's own |
| Counted | a bill of a committed batch, not cancelled, not taken out (§4.10). An upsell or a drop is no bill and is not in it |
| A month's row | Houzs pays — bills, Sales, Bill to HC; we pay — the same (with how many are still open), and **Commission**, what the month's closed salespeople are paid (§4.11's closes, summed); **Gap** = we − Houzs; **Carried** = as the month ends, the bills we have paid that Houzs has not, less the ones Houzs has paid and we have not — a bill one side never pays stays carried |
| The month picked | the bills its two sides pay apart, in two lists — *We pay in {Mon} · Houzs does not*, *Houzs pays in {Mon} · we do not* — and *Below deposit in {Mon} · neither pays*; each bill with its fair day, SO date, the day its deposit was reached, Sales, Bill to HC and what the other side does |
| From | the first month the portal pays (`comm_cutovers`), a year of months at most |
| Export | *Export {Mon YYYY}* (Revenue · Export): the picked month whole as an Excel workbook — Summary (with each brand on both sides), **every** bill Houzs pays, every bill we pay, the bills paid apart, the bills under their deposit — `/revenue/<sub>/tally/export?month=YYYY-MM` |

A month's gap is exactly the bills its two sides pay apart. It is the portal's
own bills read by Houzs's rule, **not the ERP's Event Commission report**: that
pays an order's goods × its fair's brand rate, with Finance's marks, a closed
month's adjustments, upsells and drops. The rates agree; the totals need not.
One read, `revenue_tally_orders` (mig `20261112190000`, SECURITY INVOKER): each
bill's goods, the portal's gate, the day its payments reached the deposit,
whether the ERP names a fair, its fair day and the month released. Pure
`lib/commission/tally.ts`; the read `revenue/_lib/tally.ts`.

## 5. Tax — Withholding instead of PCB

Revenue salespeople have **no PCB**. They pay **Withholding Tax at 2% of total
salary**, and it is a per-person tick — some are withheld, some are not (user,
2026-08-31).

This is the one place the commission work touches shared payroll machinery, so
it lives in its own migration (`20260831020000_withholding_tax.sql`) and is
deliberately conservative:

- `hr_staff_costs.tax_mode` ∈ (`pcb`, `withholding`, `none`), **defaulting to
  `pcb`** — every existing employee is untouched.
- `hr_staff_costs.withholding_rate` defaults to `0.02`, editable per person.
- `hr_monthly_payroll.withholding_tax` defaults to 0, so the net formula is
  arithmetically identical for everyone still on PCB.
- Gross, the statutory wage base and the run's CTC total are **unchanged**.
  Withholding Tax is an employee-side deduction exactly like PCB, so payroll
  funding and the GL posting are untouched.

**Verified**: the migration was dry-run against the live schema and the
recompute fingerprint over all 38 existing payroll rows is byte-identical
before and after (`a3a28e0c…`), with total withholding of 0. A staff flipped to
`withholding` produced gross 1,000 → PCB 0 → WHT 20 → net 980.

Revenue staff also need **no schema change to be paid pure commission**:
`hr_staff_costs.basic_salary` already allows 0 (migration 141; HV020 is the
precedent), `hr_employment_type` already has `commission_eligible`
(migration 120), and the statutory base is `prorated basic + statutory
allowance` — with both at 0, every statutory lookup returns 0 by itself.

The Add Staff form (People → People Management → Add person) is where that is
filed: picking any `payroll_source = 'commission'` department shows a **Fully
commission based** tick, on by default, which locks basic / statutory
allowance / non-statutory allowance at 0.00 and saves the person as
`commission_eligible`. Untick it for the odd Revenue hire who does draw a
basic. The tick does not touch `tax_mode` — Withholding Tax stays the
per-person tick on the sub-department's Staff Hierarchy page (§5).

The Edit form (own page and the person card) carries the same tick for a
person in such a department, in place of the Employment Type select. While
it is on, the Salary and Statutory sections are not shown at all and a save
writes only the four columns that say "fully commission based"; the statutory
categories are left as they were. The card's Details panel and the person
page read the same way (`isFullyCommissionBased` in `src/lib/staff-form.ts`:
`commission_eligible` AND a commission department — outside one, the flag
keeps its older "basic + commission rules" meaning and the pay fields stay).

> ⚠️ **Remittance is not built.** PCB is filed to LHDN through the statutory
> export; WHT goes to LHDN on a different form. The statutory route needs a WHT
> section before the first Revenue payroll is actually paid out (§11 Q4).

---

## 6. What the ERP export actually looks like

Confirmed against `July SO.xlsx` (2026-08-31). The parser
(`src/lib/import/erp-sales-order.ts`) reproduces every figure below.

| | |
|---|---|
| Rows / orders / agents | 3,261 lines → **691 orders** → **40 agents** |
| Date range | **2026-07-01 → 2026-08-15** (473 July orders + 218 August) |
| July / August value | RM2,861,361.30 / RM1,243,027.00 |
| Cancelled | 1 (`ZZTEST-0001`, `Cancelled = 'T'`) |
| Branches | KL 2,470 · PG 677 · SRW 102 · SBH 12 lines |
| Collection state | 324 orders fully paid · 360 part-paid · 6 unpaid |

**One row per order line; the order header repeats on every line.** Grouping is
by `Doc. No.`.

Five things that shaped the design:

1. **`Total` and `Tax` appear TWICE** — once in the order-header block and once
   in the line block. A naive header-name map resolves `Total` to the *line*
   total and every package order looks discounted. Columns are therefore
   resolved *relative to `Item Group`*, which separates the two blocks. With
   that fixed, header `Total` = `SubTotal (Ex)` = Σ line `Total (Ex)` for **all
   691 orders**, tax is always 0 and `Discount` is never used.
2. **Package pricing.** 607 of 691 orders put the whole order value on ONE line
   (usually the mattress); the bundled bedframe/pillows/protectors are qty > 0
   at RM0. Per-line amounts are *not* a per-product revenue split — only sums
   across an order are meaningful. ACC has 1,523 lines / 3,042 units but only
   **13 lines carry money** (RM4,683 in the whole file).
3. **The agent is a free-text name with no code, and the names are dirty** —
   trailing spaces (`"MELVIN CHONG "`, `"ETHAN SOO "`), mixed case (`Peifen`,
   `Zack`, `Lim Yau Wei`, `Hwasheng`), plus non-people (`OTHERS`,
   `Test Sales Director`, `HOUZS CENTURY`, `GRACE`). Hence `comm_agent_aliases`
   (many spellings → one person), not a code column. **Of the 40 agents, exactly
   one (`SIA JONAS`) already exists in the staff master — and in Marketing, not
   Revenue.**
4. **No time of day** — every `Date` cell is midnight, so the order in which
   bills were written can only come from the running `Doc. No.` (SO-012578 …
   SO-013266; sorting 688 orders by number gives just 2 date inversions). The
   importer uses it to *suggest* Open Bill ranks. In July, 300 of 473 orders
   were their agent's 2nd bill or later that day — picking all of them by hand
   would be unreasonable.
5. **The export is a date RANGE, not a month.** A "July" file carrying six
   weeks of orders would pay August work inside the July run, so
   `selectPeriod()` filters to the calendar month and reports what it dropped.

`BALANCE` feeds `sales_orders.paid_amount` (a generated column,
`order_total − balance`), which is what the deposit gate measures.

---

## 7. Data model

New tables. `sales_*` = imported facts, `comm_*` = config + results. The dormant
`commission_rules` / `commission_inputs` from migration 123 are marked
**DEPRECATED** — never wired to any UI, and too weak for this.

| Table | Holds |
|---|---|
| `comm_sub_departments` | Fair, and whatever comes next |
| `comm_schemes` | knobs, component switches, deposit threshold, default rate mode, `cloned_from_scheme_id` |
| `comm_ranks` | `title_id` → `titles` (replaced `tier_key` / `tier_label` 2026-09-03), rank, rate, `can_recruit`, the monthly `group_sales_threshold`, the earned `personal_sales_threshold` × `consecutive_months` |
| `comm_item_groups` | ERP group → commissionable? |
| `comm_kpi_items` / `comm_kpi_thresholds` | KPI items — a SKU (`product_code`), a special or a fabric series (`option_pool` / `option_value`; the series since 2026-10-29), effective-dated — and the qty ladder |
| `comm_cost_ratios` | a SKU's own Revenue Team cost ratio, per scheme (2026-09-27) |
| `comm_open_bill_rules` | 50 / 40 / 30% |
| `comm_brands` | Akemi / Zanotti / Ergotex + the Item-Code prefixes that identify them, and the ERP brandings that are them (`sub_brands`: HAPPI SLEEP is Akemi's, 2026-10-31) |
| `comm_margin_bands` | each brand's margin ladder (incentive / reference / penalty) |
| `comm_promotion_rules` | the promotion criteria, recorded with `is_enforced = FALSE` |
| `comm_hierarchy` | effective-dated upline + attained rank + `rate_mode`; one position per person |
| `comm_agent_aliases` | ERP agent name → `hr_staff_costs` |
| `sales_import_batches` | one per file; one `committed` batch per sub-department and period |
| `sales_orders` / `sales_order_lines` | the raw facts, plus `brand_code`, `cost_amount` and `raw` JSONB |
| `sales_order_open_bill_tags` | the picks, with `auto_suggested` |
| `comm_runs` | one per sub-department per month |
| `comm_statements` / `comm_statement_lines` | results + the audit trail; `rank_title_id` (title of the rank paid) and `promotes_to_title_id` (the ratchet, previewed) |
| `comm_statement_brand_margins` | the per-brand margin behind one statement — which brand capped the incentive |
| `comm_order_releases` | which orders have been paid — the deposit gate's safety net |
| `comm_title_promotions` | every time a title was raised — by an applied run (`run_id`) or a manual placement (`run_id NULL`). Never lowered here; reopen writes nothing |

Changes to existing tables: `departments.payroll_source`,
`hr_staff_costs.tax_mode` + `withholding_rate`,
`hr_monthly_payroll.withholding_tax`.

**Cycle safety, twice.** `comm_hierarchy` has a `BEFORE` trigger that walks the
chain and rejects a cycle (depth cap 20); the engine independently carries a
visited set and depth cap, in both the override roll-up and the group-revenue
roll-up. Assigning a manager to their own downline through a targeted card drop,
the Upline picker or a connector would create one; each path rejects that move.
A cycle here would be a silent money bug rather than a crash. Blank-space
dragging only changes the visual layout.

**RLS:** `principal` ALL, `hr` ALL, `finance` **DENY**, `dept_manager` DENY.
These tables *are* individual salary detail, and CLAUDE.md's standing rule is
that Finance never sees per-employee pay.

---

## 8. Engine placement — hybrid, per the Director Salary precedent

Math in **TypeScript** (`src/lib/commission/`), atomic write via one RPC
(`apply_commission_run`). Same choice the user made for the salary engine.

```
src/lib/commission/
  types.ts        — inputs/outputs, no Supabase types
  engine.ts       — six passes: deposit gate → group revenue → rate
                    resolution → C1/C2/C3 (each bill scaled by its margin
                    penalty) → C4 → monthly margin incentive. Every helper
                    exported.
  engine.test.ts  — 88 worked examples incl. every figure the briefs quote
src/lib/import/
  erp-sales-order.ts       — the parser (column resolution, dates, agents, sequencing)
  erp-sales-order.test.ts  — 25 tests on a golden grid mirroring the real export
```

```
src/lib/commission/
  run-payload.ts       — the seam: Postgres rows -> EngineInput, EngineResult
                         -> the save_commission_run payload
  run-payload.test.ts  — 16 tests on the mapping itself
src/app/(portal)/revenue/
  run-actions.ts       — computeRun / applyRun / reopenRun, plus the two
                         review-board edits (Open Bill rank, manual margin)
```

### 8.1 The write half — three RPCs

`save_commission_run` / `apply_commission_run` / `reopen_commission_run`
(migration `20260831040000`). All three are **SECURITY INVOKER** on purpose:
RLS is the outer wall — principal and hr only, and hr may only touch a *draft*
payroll row — and the explicit guards inside are the inner one. A SECURITY
DEFINER here would quietly hand HR the ability to rewrite a submitted month.

They do no arithmetic beyond checking that the numbers handed to them add up.
The invariants, none of which the client is trusted with:

1. Sum of a statement's lines = its `total_commission`. (The five components
   already tally to the total by CHECK; this covers the drill-down.)
2. Sum of the statements = the run's total.
3. An **applied or locked run is never overwritten in place** — recomputing it
   would leave money in payroll describing statements that no longer exist.
4. Payroll is written only for a month whose payroll run has not **settled**
   (submitted / approved / paid) and whose rows are all still draft. A
   *rejected* payroll run is dead and does not block — a period legitimately
   holds several `payroll_runs` rows.
5. An order is released exactly once, ever (`comm_order_releases.order_no` is
   UNIQUE), so an order carried forward by the deposit gate cannot pay twice.
6. **Reopening reverses everything the apply wrote**: `commission_amount` back
   to 0 and the releases deleted, so the orders return to the pool.

`apply_commission_run` also refuses while **any warning stands**. That is not a
nag: every warning the engine raises is a case where it knows the figure is
wrong — an unclassified item group whose revenue it silently dropped, a
salesperson with sales and no rank paid at 0%, a placement that should not
exist.

### 8.2 What the run remembers

`comm_runs` carries three JSONB snapshots — `released_orders`,
`deferred_orders`, `penalised_orders` (migration `20260831030000`). These could
all be recomputed from `sales_orders`, and the period page did exactly that
before the run existed. A run must not work that way: **re-importing a month
replaces every `sales_orders` row**, so a run that recomputed its own history
would silently disagree with the money already in payroll.

`hr_monthly_payroll.source` gains a fourth value, `commission`. The other three
all describe a human putting the number there; a Revenue row is *derived*, and
rewritten on every Apply, so a hand edit to one will not survive the next run.

### 8.3 Carry-forward

A run's input is not just its own month. It is every committed order up to and
including that month which no applied run has paid for yet — so an order the
deposit gate held in June arrives in July's run, at its **original**
`period_month`, and the statement line says "carried from 2026-06". Orders an
earlier run already paid are still passed to the engine, flagged: dropping them
at the query would work for commission but their revenue would vanish from
group sales, and group sales drive promotions.

Status: **built and green** — 710 tests pass across the suite (was 555), and the
three RPCs were proved on the live schema in a rolled-back transaction: both
tally guards refuse, warnings block the apply, an applied run refuses to be
recomputed, a rejected payroll run does not block while a submitted one does,
and apply then reopen leaves payroll exactly where it started (gross 10,000,
PCB 0, WHT 200, net 9,800, then back to 0).

---

## 9. The consolidated rules page

> **Moved 2026-08-31**, out of a tab inside Settings — a principal + finance
> page with no sidebar entry for HR, so the one screen that configures HR's own
> payroll was reachable by URL alone.
>
> **Moved again 2026-09-01** with the rest of the module (§3.0). It is now
> `/revenue/<sub-department>/rules`, the third tab of a sub-department. The
> Product List went with it and stayed at department level,
> `/revenue/products`: `comm_products` carries no `scheme_id` — there is one
> cost master for the whole department — and the user confirmed on 2026-08-31
> that it stays with the module rather than returning to Settings. Still
> Principal-only: HR sets the rules, not what a product costs.
>
> The layout below is unchanged apart from the picker (see next paragraph).
>
> **Tabbed 2026-09-05.** The sections are a tab rail on the header's rule —
> `?tab=scheme|ladder|groups|kpi|thresholds|open-bill|brands|promotion|ranks`
> (2026-10-08: `thresholds` folded into `kpi`, which moved to the end, after
> `directors`; an old `?tab=thresholds` opens it)
> — one section on screen at a time, the numerals kept on the section heads.
> *+ Generate new sub-department* moved into the header's action slot and
> opens its panel above the active tab. Section IX, the salespeople, moved to
> Staff Hierarchy's **Team** tab (§10) — beside the chart that moves them —
> and the same evening the number went to the ninth tab, **Ranks** (§3.1):
> the rate catalogue the ladder picks from.
>
> **Gated 2026-09-11.** The rail shows only the tabs the scheme uses. Scheme
> rules, Title ladder and Ranks are always there; every other tab is a table
> one switch on Scheme rules reads, and it appears only while that switch is
> on (user, on IR's page: "上面的 tab 是 depend on 我 turn on 它才会跳出来"):
> KPI item allowance → Item groups, KPI items (with the threshold ladder, and
> since 2026-10-08 also while an item or a rung is recorded); Open
> Bill bonus → Open Bill rates; Below-margin penalty *or* Monthly margin
> incentive → Brands & margin bands (one brand ladder holds both kinds of
> rung). Promotion criteria has no switch — it is recorded policy — so it
> shows while anything is recorded. One guard: a scheme that has already
> classified item groups keeps that tab whatever its switches say, because
> Product revenue commission reads the classification (§4.0) and a rule the
> run applies must stay in sight. So IR shows three tabs and Fair nine; a
> `?tab=` naming a hidden tab opens Scheme rules, where its switch is.
> `lib/commission/rules-tabs.ts`.

One page holds every rule, threshold and per-person tick, laid out as dense
tables following `DESIGN.md` v3.0 (`.ledger-table`, `.num`, `.sect-head`).

**Scoping is the route's job, not a picker's** (2026-09-01). It used to open a
sub-department picker at the top and filter the page from it; the sidebar now
asks the same question one level up, and `/revenue/fair/rules` loads Fair's
scheme and nothing else. Two answers to one question is how a ladder gets
edited while another team's name is on screen. **+ Generate New Sub-Department**
stays on the page — a new one usually starts as a clone of the ruleset you are
looking at — and the new sub-department appears in the sidebar.

**I. Scheme rules** — one row per switch, so the whole calculation is visible at a glance.

```
RULE                                    SETTING
Product revenue commission              [✓]
KPI item allowance                      [✓]
Open Bill bonus                         [✓]        basis  ( ) % of revenue  (•) uplift on commission
Hierarchy override                      [✓]        include KPI revenue in the base  [ ]
Deposit gate                            [✓]        threshold  [ 50 ] % of order total
Default rate mode                                  ( ) Fixed   (•) Variable
```

The three group-package parameters IR added (§15.3) — Group sales layers,
Override layers, Direct-line limit — sit in the same table but are not
switches: `updateScheme` requires them at 2 / 2 / 3 whenever Group incentive
package is on, and blank means "every layer" for a percentage-only scheme.
Their ON cell wore a dash, which read as a switch that cannot be turned on;
since 2026-09-11 it wears an **`IR`** chip instead, on every sub-department's
page, so the row says whose parameters these are (user: "把那个 dash 换成
IR … 这样就知道它是属于 IR").

The table's ORDER is the saved scheme's, not the catalogue's (same day, user:
"默认是 IR 专属的排在最上面 … 接下来排我现在打勾的那些 … 剩下的 balance，你就放那些没
有打勾的"): the three IR parameters first, then the switches that are on, then
the switches that are off, Default rate mode last. Inside a group the
catalogue order holds, and a row moves only when Save lands — the page
re-reads the scheme — never while a box is being ticked.
`lib/commission/scheme-rule-order.ts`.

**Since 2026-10-10 (the HR revamp handoff, user: "100% same with
prototype")** Scheme rules is the prototype's: the eight components as
switches in ONE fixed order (Product revenue · KPI item allowance · Open
Bill bonus · Hierarchy override · Below-margin penalty · Monthly margin
incentive · Group incentive package · Deposit gate), a dot on each switch
changed since the last save, Save / Saved at the section's top, and what a
component needs besides its switch opened under its row while it is on —
Group incentive's three layer settings (2 · 2 · 3 when it is switched on),
how Open Bill pays, whether the override base counts KPI revenue, the
deposit gate's %. The default rate mode sits under *Defaults* (the
Revenue Team cost basis sat there too until 2026-10-11 — Product List ›
Costing Setting is its only place now). The on-first ordering and `scheme-rule-order.ts` went
with the table (`_components/rules/SchemePanel.tsx`).

**II. Title ladder** — `comm_ranks`. One rung per title. The **title is
fixed** once the rung exists (2026-09-05 evening: "选好后 title 就是 fixed 的") —
only the blank row at the bottom, the one that adds a rung, has the title
dropdown (the Revenue Department's titles, §3.1). The **Rank column is a
dropdown** of the catalogue (§3.1, "Rank B · 8%"; a rank another title holds is
greyed with that title's name), and the **rate is read-only** — it follows the
rank. Adding a rung mints its `rank_key` from the title's initials and the
rank's rate. A rung takes at most one gate: a monthly group-sales target, or
an earned personal-sales streak (§3.1.1).

```
TITLE                       RANK          RATE    CAN RECRUIT   GROUP SALES TARGET   PERSONAL SALES STREAK
[Revenue Specialist      ▾] RANK E         5.00%      [ ]              —                  —
[Senior Revenue Special… ▾] RANK D         6.00%      [✓]              —          100,000 × 2 mths
[Team Assistant          ▾] RANK C         7.00%      [✓]        300,000.00                —
[Senior Team Assistant   ▾] RANK B         8.00%      [✓]              —                  —
[Team Leader             ▾] RANK A         9.00%      [✓]              —                  —
[Senior Team Leader      ▾] RANK SS       10.00%      [✓]              —                  —
[— pick a title —        ▾] lettered by      11      [✓]              —                  —        [ Add ]
                            its rate
```

**III. Item groups** — `comm_item_groups`, with last month's revenue beside each
row so the impact of a tick is obvious.

```
ITEM GROUP    COMMISSIONABLE    JULY REVENUE
MATTRESS           [✓]          2,326,517.00
SOFA               [✓]            436,455.00
BEDFRAME           [✓]             63,602.00
ACC                [✓]              3,133.30
DINING             [✓]              2,000.00
TRANS              [ ]             27,444.00
OTHER              [ ]              2,210.00
```

**IV. KPI items** — pick from the ERP's product codes; qty and value from last
month shown so the cost of a rate is visible before it is saved. *(2026-09-27:
set on Product List › Add-on / KPI Items — SKUs and Maintenance specials,
effective-dated; this tab listed them read-only. 2026-10-08: set HERE again —
section XI, the last tab, with the ladder (V) under the items; the Product
List tab is gone. §4.3.)*

```
ITEM CODE                     NAME                    KPI AMOUNT   ACTIVE   JULY QTY
AK-CS AIRLOFT COMFY PIL       Cool Silk Airloft         50.00       [✓]        467
NTYR-CS LTX PIL + CSC         Latex Pillow + CSC        50.00       [✓]        368
AK- ESSENTIAL BOLSTER         Soft Bolster              30.00       [ ]        433
                                                        [ + add item code ]
```

**V. KPI threshold ladder** — `TIER · MIN QTY · BONUS %` (Tier 1 · 10 · 20%). *(On the KPI items tab, under the items, since 2026-10-08.)*

**VI. Open Bill rates** — `1st 50% · 2nd 40% · 3rd 30%`.

**VII. Brands and margin bands** — a brand picker, then that brand's ladder.
Incentive rows carry an RM amount, penalty rows a multiplier; the two never mix
in one column, so the table reads as one continuous ladder.

```
BRAND: ( ) Akemi  (•) Zanotti  ( ) Ergotex        item code prefixes [ ZNT-, ZN- ]

BAND                   KIND        MARGIN    COMMISSION    MONTHLY INCENTIVE
Incentive Tier 2       incentive   >= 43%       full            +1,500.00
Incentive Tier 1       incentive   >= 36%       full            +1,000.00
Standard margin        reference   >= 33%       full                   —
Low margin             reference   >= 30%       full                   —
Below margin Tier 1    penalty     <= 27%       x 50%                  —
Below margin Tier 2    penalty     <= 25%       x 25%                  —
Below margin Tier 3    penalty     <= 24%       x 0                    —
                                                        [ + add band ]
```

**VIII. Promotion criteria** — read-only for now, with an `enforced` column that
is off everywhere. Rows in the same `ALT` group are ANDed; different groups are
alternatives.

```
FROM → TO      ALT   CRITERION              THRESHOLD        ENFORCED
5% → 6%         1    Personal sales         100,000 x 2 mth     [ ]
6% → 7%         1    Group sales            300,000             [✓]
7% → 8%         1    Group sales            500,000             [ ]
7% → 8%         1    KPI items per head     10                  [ ]
7% → 8%         2    Group sales            500,000             [ ]
7% → 8%         2    Margin band            Incentive Tier 1    [ ]
7% → 8%         3    Group sales            700,000             [ ]
8% → 9%         1    Group sales            700,000             [ ]
8% → 9%         1    Margin band            Incentive Tier 1    [ ]
8% → 9%         1    KPI items per head     10                  [ ]
```

**IX. Ranks** — `comm_rank_defs`, the catalogue (2026-09-05 evening, §3.1). One
row per rank: the letter as a chip (counted from the top, never typed) and the
**rate** — the only place a rate is typed. Nothing else: which title a rank is
paid to is the ladder's business, not this tab's (user 2026-09-06, "这边主要是
setting for rate"). A blank row adds a rank; an unused rank can be removed; a
rank a title sits on cannot. Re-rating a rank changes what every month from now pays on it; a month
already computed keeps the rate it snapshotted. Adding a rank above the others
moves every letter down, and a rank nobody has put a title on yet still holds
its place.

*(IX was the salespeople until earlier the same day — **moved** to Staff
Hierarchy's Team tab, see §10. It sat here as the per-person tick table with an
upline picker on every row, which made two places to move somebody. Now the
chart moves people and the table sets the rank, and they are two tabs of one
page.)*

---

## 10. Other UI

Below `/revenue/<sub>`, runs (`uq_comm_run_per_sub_dept_period`), scheme rules,
the Team table and sales batches stay scoped to that sub-department. The
hierarchy canvas also shows its active sibling sub-departments, with each
scheme and membership kept separate. The IR continuation adds `sales_import_batches.sub_department_id`
and one committed batch per (sub-department, period). Carry-forward and paid
order identities use that same boundary. The existing Houzs ERP feed always
belongs to Fair; an IR file import cannot supersede Fair's batch.

| Route | Purpose |
|---|---|
| `/revenue` | no page of its own — redirects to the first sub-department. Serves the old `/hr-costing/commission/*` links and the not-set-up-yet case |
| `/revenue/<sub>` | **Commission Calculation** — months with sales data and this sub-department's run status against each. Sidebar: *Comm Cal* |
| `…/<sub>/hierarchy` | **Staff Hierarchy** — the combined department chart, and `?tab=team` the route's Team table (both below) |
| `…/<sub>/rules` | **Rules** — every rule the engine reads (§9) |
| `…/<sub>/[period]` | run dashboard: hero total, per-salesperson `.ledger-table` (PR / group / C1 / KPI / Override / Incentive / Total), warnings, penalised bills, orders waiting on a deposit, Compute + Apply + Reopen |
| `…/<sub>/[period]/statement/[staffId]` | one salesperson's month ringgit by ringgit — the figures, margin brand by brand, and a section per component drilling into `comm_statement_lines` |
| `…/<sub>/[period]/import` | Sales import wizard: parse → period + cancelled report → **agent matching** → commit, scoped to this sub-department |
| ~~`…/<sub>/[period]/open-bill`~~ | gone 2026-10-31 (the Open Bill amendment at the top) |
| `/revenue/products` | item code → unit cost + brand — department-wide, Principal only |

All of `/revenue` is Principal + HR (`canAccessRevenue`); the Product List
narrows to Principal (`canAccessProductList`).

The deferred-orders list is a section on the run dashboard rather than a page
of its own: it is read once, alongside the total it is holding back.

**Org chart** (combined canvas, 2026-09-11). Built with **`@xyflow/react`**, with
database-style connector lines and three visual levels: a tinted outer frame
for each sub-department, growing rounded rectangular frames around its teams, and member
cards. The overview loads permitted active siblings of the route's department
that have an active scheme. Each membership keeps its own title, rank and
upline, even when the same person appears in several regions. Subdued title
badges show the full membership title and a small mnemonic; pay and rank chips
remain neutral. Department shortcuts and search move the viewport without
merging those memberships.

**Drag to arrange or transfer.** Team borders and headings move whole teams to
free world coordinates on the pannable canvas. Members align in hierarchy rows
inside each team; a blank-space card drop springs back to its slot. Its frame
stays steady while the card is carried. Holding over a
specific person for 450ms arms a transfer, with the intended upline shown before
release. An accepted transfer carries the member's subtree, preserving all
descendant relationships, and realigns the affected teams around their existing
leaders. Frames grow or shrink with those memberships. A failed or cancelled transfer returns to the starting
arrangement. Blank-space drops never detach a member; the Upline menu's Top of
team action does that explicitly.

Dragging a team or department heading or border with the left or right mouse
button, or touch, moves all its members together; heading arrow keys also move
the group. Escape, pointer cancellation and lost capture restore its original
layout. On release, overlapping teams and departments move aside as whole groups.
**Tidy** aligns hierarchy rows and separates overlaps, keeping freely chosen
team leader origins. There is no fixed page grid or manually resized team box.
Browser layout memory is scoped to the set of schemes; each card is identified
by scheme and staff ID.

**Motion.** Transferred members settle with a gentle 500ms spring; neighboring
groups use a 500ms transition without overshoot. Connectors have rounded corners,
and a fading halo marks the landing. If needed, the camera eases out over 400ms,
then focuses the destination after the cards settle. Pointer or wheel input
cancels automatic camera movement. Reduced motion skips these animations.

**Validated upline edits:** targeted drops, a card's Upline picker, the selected
member's Change upline action, and connectors within a sub-department all call
`moveOnChart` with the membership's scheme and raw staff IDs. On the home
sub-department, `moveReportingLine` writes `hr_staff_costs.reports_to`, and the
database derives the effective-dated `comm_hierarchy` position from the
company line and title. Elsewhere, `moveMembership` changes that scheme's own
membership without touching People. Existing cycle, title, direct-line
capacity and permission checks still apply. Cross-sub-department drops and
connectors are refused, including between two memberships of the same person.
Rearranging cards, or passing over a target without arming and releasing it,
does not change an upline, title or rank.

**Team tab** (2026-09-05, was Rules IX). One row per salesperson: name, the
title they hold, their rank, rate mode, upline, Withholding Tax. The user's
line between the two tabs: "Hierarchy table 那边 … 是可以随意调动的; Team
table 那边 … 只可以换它的 rank 罢了" — so the chart's targeted drops, Upline
picker and connectors change the line, and the table changes **nothing but the rank** (with the rate
mode, which is the rank's own setting; `setStaffRank`). Its Upline column is
text — who they earn under here. A title gives its rank on its own (the floor
rung, by trigger), so the table only ever raises one. The route's chart region
and Team tab share one `loadTeam` read; other chart regions load their own
schemes. An explicit upline edit is therefore what that sub-department's table
shows when it re-renders. Withholding Tax stays editable here because it is a payroll fact of
the person with no other home in the module.

Two shapes since 2026-09-10 (memberships per sub-department): on the **home**
sub-department (the department's oldest — Fair) the rows are the whole
department, **Title** is the company title (read-only: the ratchet, §3.1.1,
raised by an applied run, lowered only on People), and somebody whose title
has no rung reads `no rank yet`. On every **other** sub-department (IR) the
rows are its members: an **Add to IR** row above the table (a person from the
department + the title they hold here, which needs a rung on IR's ladder), a
Title picker per row with the company title in small print beneath when it
differs, and a **Remove** on the row once nobody earns under them. Nothing on
an IR row touches People.

```
NAME            TITLE                 RANK              RATE MODE        UPLINE                 WITHHOLDING
YUNY            Team Leader           [Rank A · 9%  ▾]  [Manual       ▾] top of a tree             [✓] 2.00 %
TAN KAR JIUN    Team Assistant        [Rank D · 6%  ▾]  [Scheme target▾] YUNY  since 2026-09-01     [✓] 2.00 %
LUCAS           Senior Rev Specialist [Rank D · 6%  ▾]  [Scheme target▾] YUNY  since 2026-09-01     [ ]
SALLY           Revenue Specialist    [Rank E · 5%  ▾]  [scheme default▾] SHAWN since 2026-09-01    [✓] 2.00 %
```

**Reports to** (2026-09-11) opens the Team tab, above the members: the
sub-department's Revenue Director(s) as chips with a Remove each, and an add
row offering the department's heads (titles with *Heads the department* under
People › Roles) not yet directing it. Both write `comm_sub_department_directors`
(`addDirector` / `removeDirector`) and come back with a note; a director is
never a row of the Team table. A member at the top of a tree reads
`top of a tree · reports to KRIS · PETER` in the Upline column. On the chart the
directors stand on a rail above every sub-department frame, each once, with one
dashed line per frame they direct landing on the frame's top edge and
`Reports to KRIS · PETER` on the frame's header — nothing is drawn inside the
frame (design A, 2026-09-12; DESIGN.md `.space-director`); People › Hierarchy
still draws its dashed line from the home sub-department's directors to the
top of every tree.

**Payroll grid change** (`PayrollRow.tsx`, built): for staff in a
`payroll_source = 'commission'` department the Commission cell is **read-only**
with a `from commission run` badge linking to that month's statement — or
`awaiting the run` when no statement exists yet. A hand edit cannot silently
diverge from the audit trail, and it cannot get past the Server Action either:
`resolveCommissionWrite` (`src/lib/commission/derived-commission.ts`, 7 tests)
drops an unchanged value that rode along with a legitimate edit and refuses one
that would actually move the number.

**Withholding Tax on the grid and the payslip.** PCB and WHT are mutually
exclusive, and both the expanded grid panel and the payslip showed only PCB —
so a Revenue salesperson's payslip reported a Net Pay that did not equal Gross
minus Total Deductions. Both now show whichever tax applies, and
`updateStaffStatutory` subtracts WHT when it recomputes net, or overriding any
statutory on a Revenue row would have quietly handed back their tax.

---

## 11. Build order

| # | Step | State |
|---|---|---|
| 1 | Migration: 22 tables + RLS + `payroll_source` + the Fair seed (ladder, item groups, Open Bill rates, brands, Akemi's margin ladder, promotion criteria) | ✅ **applied live** 2026-08-31 |
| 2 | Withholding Tax migration (tax_mode, WHT column, trigger branch) | ✅ **applied live**, regression-verified |
| 3 | Pure TS engine + tests | ✅ 91 tests |
| 4 | ERP parser + tests | ✅ 25 tests, verified against the real file |
| 5 | **Create the ~39 salespeople** in the Revenue Department | ⛔ blocked — needs the staff list (Q2) |
| 6 | The rules page (§9) + Product list | ✅ built; moved out of Settings 2026-08-31 |
| 7 | Org chart (`@xyflow/react`, nested department spaces, layout dragging and explicit upline edits) | ✅ built |
| 8 | Import wizard + agent matching | ✅ built |
| 9 | Open Bill board | ✅ built |
| 10 | `save_` / `apply_` / `reopen_commission_run` RPCs + run dashboard + statement drill-down | ✅ built, **applied live** 2026-08-31 |
| 11 | Payroll read-only Commission cell + WHT on the grid and the payslip | ✅ built |
| 11a | Rung → title, the title ratchet, can-recruit by title, `+ add rung` (§3.1.1) — `20260903030000_rank_title_ratchet.sql` | ✅ built, **applied live** 2026-09-03; apply → reopen walked in the browser |
| 11b | One rung at a time + the earned personal-sales streak gate (100k × 2 → Senior Revenue Specialist) — `20260903040000_personal_sales_streak_gate.sql` | ✅ built, **applied live** 2026-09-03 |
| 12 | Cost feed → margin penalty and incentive go live | ⛔ blocked — the SO export has no cost column (Q1) |
| 13 | WHT remittance in the statutory export | before the first real payout |
| 14 | Revenue Dept P&L / pool 1090 wiring | separate scope |

Steps 6–10 are done. What is left needs answers, not code: step 5 (the staff
list) is the practical blocker on running a real month, and steps 12–14 wait on
Q1, Q8 and a separate scope.

---

## 12. Open questions

| # | Question | Why it matters |
|---|---|---|
| ~~**Q1**~~ | ~~**Where does cost come from?** The sales-order export has no cost column…~~ **Answered 2026-09-05 by the ERP live feed (§14):** every delivered line carries the ERP's `line_cost_sen`, stamped onto `sales_order_lines.cost_amount`; the Product List is the fallback for a line the ERP sends without one. Only file-imported months still depend on the Product List. | closed for live months |
| **Q2** | The **staff list** for the ~39 salespeople — names, NRIC, bank accounts, hire dates, sub-department, upline, attained rank, manual/scheme rate mode, and who is withheld. | nothing can run until they exist in `hr_staff_costs` |
| **Q3** | **Brand mapping** for Zanotti and Ergotex. Akemi is seeded as `AK-` / `AKE` (those codes carry AKEMI product descriptions). The July export's other prefixes are `NTYR- JM- AERO- HOK- DSL- AMN- CH-` — which belong to which brand, and what happens to the ones that belong to none? | an order that resolves to no brand blocks that person's incentive |
| **Q4** | The **KPI product list**: which of the 26 ACC item codes, at what amount? Sizing check — RM50 on the five commonest pillow codes would have paid **≈ RM63,000** of KPI in July against ≈ RM141,000 of product commission at a flat 5%. | drives `comm_kpi_items` |
| **Q5** | The **Zanotti and Ergotex ladders** — only Zanotti's Tier 1 (33%) is known, and Ergotex has none. Until a brand has a ladder, selling it blocks that salesperson's incentive entirely. | seeded partially, by design |
| **Q6** | What promotes **5% → 6%** is recorded as *personal* sales (at 5% you cannot hold a team) — confirm that reading. | `comm_promotion_rules` |
| **Q8** | **WHT remittance** — which LHDN form / schedule, so the statutory export can produce it. | legally required before the first payout |
| **Q9** | Is the deposit threshold really **50%**, and is it the same for every sub-department? | it is a per-scheme setting; 50% is seeded |
| **Q10** | Should the Revenue Dept manager (`dept_manager` role) see their team's commission? | RLS scope; DENY for now |
| ~~**Q11**~~ | ~~A 5% Revenue Specialist who sells 300k on their own is paid at 7% and titled Team Assistant, skipping 6%.~~ **Answered 2026-09-03: no skipping.** They stay a Specialist until two months running of 100k make them Senior; only then does the 300k gate apply. Built as the earned streak gate + one-rung-per-month rule (§3.1.1). | closed |

---

## 14. ERP live feed (2026-09-05)

The xlsx import is no longer the only way sales orders arrive. The Houzs ERP
(`Houzs-Century/Houzs-ERP`, a Cloudflare Worker over Supabase) **pushes every
changed sales order to the portal seconds after it is saved**, using the same
outbox + pg_cron + pg_net shape it already runs for its 2990 POS mirror. The
portal upserts it into the SAME `sales_*` tables, so nothing below the import
step changed.

```
scm.mfg_sales_orders (+items, +payments)  ── AFTER trigger ──▶  scm.venture_portal_outbox
        pg_cron 10 s → net.http_post ──▶  POST /api/erp/v1/sales-orders   (x-sync-secret)
                                              │  src/lib/erp-sync/contract.ts  (sen→RM, PII off, statuses)
                                              ▼
                                   ingest_erp_sales_order(p_order)   [atomic RPC]
                                              │
                       sales_import_batches (source = 'erp_sync', ONE per period, stays committed)
                       sales_orders (upsert by doc no) + sales_order_lines (replaced) + Open Bill suggestions
                       erp_sync_events (every delivery, its outcome, held payloads)
```

What the feed changes, and what it does not:

| | |
|---|---|
| One committed batch per period | unchanged — a live month has ONE `erp_sync` batch that orders are upserted into; the importer refuses a live month and the feed holds deliveries for a file-imported one |
| `cancelled` | for a live order means *excluded from commission*; `erp_status` / `erp_on_hold` say why. The ERP's own rule is mirrored: CANCELLED / DRAFT / the hold marker earn nothing, **CLOSED still earns** |
| cost | now per line from the ERP (Q1 closed) |
| brand | the ERP's `branding` column first, then the lines, then the Item Code prefixes |
| salesperson | the ERP's `scm.staff` uuid, matched once on the Comm Cal page and remembered (`comm_agent_aliases.erp_salesperson_id`); the spelling match is the fallback |
| Open Bill | the ERP has a real creation time, so 1st/2nd/3rd bill of the day is derived from it and re-suggested as orders arrive; human picks are never touched |
| applied / locked months | the feed never writes into them — the delivery is **held** with its payload, counted on the Comm Cal page, and replayed by a human after `reopen_commission_run`. Cross-period clawback is still §13 |
| ordering | `snapshotAt` from the ERP; an older snapshot arriving late is ignored |
| the Comm Cal page | shows the feed: last event N s ago, salespeople to match, held deliveries per month with Replay, the last 15 deliveries |

The contract the ERP team builds against, and the SQL they apply, live in
`docs/erp-sync/`. The receiver is the portal's only POST route handler — the
machine-ingest exception in CLAUDE.md.

**The key (2026-09-13).** The ERP built the push side as a Worker cron drain
(its PR #3751, *Venture Portal Feed* page). The secret it sends with is
generated on that page and pasted once on Fair's Comm Cal page — the *Houzs ERP
link* card — where it is kept in Vault and read by the receiver; `ERP_SYNC_SECRET`
on Vercel is optional from here on. The card also shows the receiver address the
ERP must send to and when the last delivery landed. `docs/erp-sync/contract.md` §2 / §5.

---

## 13. Non-goals (v1)

- No clawback / cancelled-order reversal across periods (an order cancelled
  after its commission was released does not retro-adjust a locked run) — needs
  its own rule.
- No automatic promotion of the **floor rank**; the portal flags eligibility
  and a human clicks. (The **title** does move by itself — up only — the month
  a higher rank is paid; §3.1.1.)
- No target / quota tracking or leaderboards beyond the group-sales figure.
- No commission accrual JV separate from the existing payroll accrual.
- The Revenue Department's own P&L, billing mode and pool 1090 flows are out of
  scope (step 13).

---

## 15. Investment Renovation (IR) — opening-month expansion gate confirmed, 2026-09-11

IR is a separate programme from Fair. The source annexure is
`revenue-ir-annexure.md`; its original wording is preserved there. Explicit
management answers below take precedence over conflicting annexure text.
The implementation is tracked in [PR #82](https://github.com/wenwei4046/Venture-Portal/pull/82),
including its release checks and deployment links. After integrating
`origin/main` at `177f0a0`, 1,147 tests passed; 120 disposable-database checks
cover the six migrations and expanded payouts. The implementation build
passed before release, and all six migrations passed a rollback-only
production rehearsal with the 60 payroll rows unchanged. These preflight
results do not themselves establish a completed deployment. See `HANDOFF.md`
for the migration list and remaining work. The fourth-line payout and
subsequent expansion rules are confirmed below. Recurring subsidy Claims
are a later batch.

### 15.1 Confirmed decisions

- **Percentage ladder:** RS remains **3%**, confirmed after a question about
  3.3%; TA is 3.5%, earned by RM200,000 personal sales in each of two
  consecutive months; TL is 4%, with an RM800,000 monthly group target.
  RS cannot recruit. TA/TL/STL may hold up to three direct lines before
  earning SDL expansion entitlement.
- **STL package replaces percentage pay when a group qualifies.** The user
  reconfirmed "取代 4%：只拿 RM6,000／达标组，另计补贴". At least one
  qualifying group switches the month's payout to RM6,000 per qualifying
  group, with no personal percentage commission or percentage override.
  The car/property subsidy has a separate RM2,000 cap per qualifying group.
  A group at RM1.5M, RM2M or more still pays exactly one package.
- **Monthly qualification and recurring group incentive.** Confirmed by the
  user on 2026-09-11: "每月重新计算，每个达标月都发 RM6,000／组". Assess
  TL's RM800,000 group-sales threshold and each STL group's RM1,000,000
  threshold afresh each calendar month. Do not accumulate sales across
  months to reach those targets. Pay RM6,000 per qualifying group in every
  qualifying month; it is not a one-time promotion reward. For example, a
  group with RM600,000 in August and RM400,000 in September qualifies in
  neither month; RM1,000,000 in each month qualifies for RM6,000 in each.
- **Fallback is explicitly TL 4%.** If no direct group qualifies next month,
  pay the TL 4% percentage structure for that month, even with a persisted
  STL title or rank. This restores percentage commission and applicable
  two-layer overrides. A title remains earned; monthly package pay does not.
- **Ordinary group targets count two generations:** own personal sales +
  directs' personal sales + their immediate children's personal sales. The
  third generation and deeper are excluded. This applies to all IR ranks.
- **Each package group reuses the leader's own sales:** for a leader L and
  direct D, its qualifying revenue is `personal(L) + personal(D) +
  sum(personal(C) for C reporting directly to D)`. Personal(L) deliberately
  appears in every direct group's target. Own RM200,000 plus A's RM800,000
  and B's RM800,000 gives two qualifying RM1M groups: RM12,000 cash incentive
  and RM4,000 separate subsidy cap. Actual combined revenue is RM1.8M;
  never sum the overlapping group targets into personal/actual revenue.
  Each group must independently meet RM1M; one group's surplus cannot make
  up another group's shortfall.
- **The first group incentive needs no TL title or three-child structure.**
  A direct line reaching the target under that formula is sufficient. The
  direct need not itself be TL, and can have zero children. A qualifying TA
  can reach the STL package without first spending a month at TL; Fair's
  one-rung-per-month restriction does not block this IR package qualification.
- **Overrides use compressed percentage differences over two actual layers.**
  TL 4% → TA 3.5% → RS 3% on an RS sale pays RS 3%, TA 0.5%, TL 0.5%.
  The rate already paid below is the maximum encountered; equal-rate layers
  pay zero but still consume a layer. Stop after two links, with no payment
  or target contribution from a third layer. Package recipients receive no
  percentage override in qualifying months.
- **Full Spec earns SDL eligibility for the initial expansion.** Full Spec means
  three direct lines, each holding three immediate directs, and all three
  groups independently qualifying at RM1M. This earns the higher **SDL**
  level and eligibility for a fourth direct. Already opened lines remain
  available after a weak month. The latest clarification limits the earlier
  permanent-entitlement interpretation: unused qualification does not grant
  an opening in a later weak month. Full Spec is not required to earn the
  first STL group package.
- **The fourth and later groups use the same payout formula.** Every line
  repeats the leader's own personal sales in its two-layer RM1M target and
  independently earns RM6,000 cash plus a separate RM2,000 subsidy cap.
- **Expansion is gated by the actual opening month.** After the initial
  Full Spec stage, four existing lines must all meet RM1M in the calendar
  month the fifth line actually opens; five of five must qualify in the
  month the sixth opens, and so on. An unused qualification from an earlier
  month cannot be banked for a later weak month. Add one line at each stage,
  with no upper limit specified. These later stages do not require each
  line to have three immediate children. A weak line prevents expansion
  that month, even if the newest line qualifies, but every independently
  qualifying line still earns its package. Already opened lines and their
  slots remain available in later weak months; future expansion beyond that
  opened capacity requires current-month qualification again.
- **Subsidy registration is once per instalment arrangement.** Register the
  hire-purchase document once, then pay monthly subject to qualification and
  the applicable instalment/cap. Re-submit when the instalment changes.
  It is a non-cash benefit through Claims, with no statutory deductions;
  do not add it to the engine's cash commission total.
- **Keep Fair's rules separate.** IR does not use Fair's KPI item allowance,
  Open Bill bonus, margin penalty or margin incentive. Its deposit gate is
  still undecided.

### 15.2 Questions still requiring business answers

1. Where do Appointment and Closing figures come from, who maintains them,
   and is the tier fixed per person or assessed monthly? Percentage
   denominators must be defined before the tier KPI can be computed.
2. What is the introducer's closing percentage and how is it split with the
   closer?
3. Confirm the house-assignment amount is RM10 per house per month and supply
   the assignment dates/data source.
4. Define IR's deposit gate. Until answered, do not silently copy Fair's 50%.

### 15.3 Implementation boundaries identified during resumption

- **Package order and catalogue:** model rate, group-incentive amount and
  per-group subsidy cap explicitly. Package ranks sort above percentage
  ranks even with a zero product rate. Letters remain generated SS, A, B…;
  they are not manually named. Catalogue uniqueness and cloning must use
  the full package rather than rate alone, so same-rate distinct packages
  do not collapse. Preserve Fair's existing percentage order and labels.
- **Pure group helper:** `src/lib/commission/ir-groups.ts` returns a separate
  breakdown for each direct: leader personal, direct personal, second-layer
  personal contributions, target result, fixed incentive and subsidy cap.
  It intentionally reuses leader revenue without mutating personal sales,
  rejects corrupt hierarchy qualification, and reports monthly Full Spec.
  The highest already opened SDL capacity must be persisted separately from
  current-month eligibility so existing slots survive later missed targets.
  Keep immutable evidence of each qualification; historical evidence does
  not bank an unused right to open a line in a later weak month. The initial
  three-by-three Full Spec test remains distinct from later
  all-existing-lines qualification.
- **Engine settings:** `groupSalesDepth = 2`, `overrideDepth = 2`, and
  `enableGroupIncentive = true` select IR's behavior. Absent depth settings
  preserve Fair's full tree/chain. A package rank supplies its monthly
  `groupSalesThreshold`, `groupIncentiveAmount`, and `groupSubsidyCap`.
  Percentage fallback is the TL rung below STL, including for somebody
  whose stored rank/title has already reached STL. A package without its
  group target must warn and block applying the run.
- **Statements/payroll:** emit one `group_incentive` statement line per
  qualifying group, include it in component totals and `total_commission`,
  and persist the qualifying-group breakdown. Keep `group_subsidy_cap`
  outside the cash total; Claims consumes this cap later. Maintain exact
  rounded line/component/run totals and the existing sum across applied
  sub-departments in shared payroll.
- **Hierarchy:** IR is a non-home sub-department and edits its own
  memberships. Enforce direct-line limits in the membership write/DB path
  as well as the chart; changing only `reports_to` would miss IR entirely.
  Start at three places, retain the highest already opened capacity in
  `opened_direct_line_limit`, and require current-period eligibility before
  an opening exceeds it. Four is the first expansion, not a permanent
  maximum. Migration `20260911060000_progressive_ir_direct_lines.sql` records
  opened capacity, effective current-period limits and immutable
  qualification evidence.
- **Order isolation prerequisite:** scope batches and carry-forward orders
  by sub-department before accepting IR's separate sales feed, including
  committed-batch uniqueness and the Fair ERP ingest path (`TODOS.md`,
  "Orders per sub-department"). This work is included in PR #82; its migration
  and matching app must be active together before an IR run can be applied.
- **Delivery batches:** (1) order isolation, rank packages, two-layer
  overrides, recruitment limits, group incentives and statement breakdown;
  (2) recurring subsidy registration through Claims; (3) tier KPI,
  introducer split and house assignments after their data sources and rules
  are defined. Each calculation change needs focused regression coverage
  plus the repository test/build checks.
