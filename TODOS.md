# TODOS — HOUZS Venture Portal

Open items only. Trimmed 2026-10-14: the done items, the April phase-by-phase
history and the "Contingency plan (if Phase 1 hits a wall)" section are in git
history (`git log -p -- TODOS.md`).

---

## Owed — the photos drivers take (2027-01-01)

- **The 2990s logo is not on them yet.** Loo sends it: white, an SVG or a
  transparent PNG of 600 px and more. Then the file goes into `public/`, its
  address into `LOGO` (`src/components/mkt/deliveries/make.ts`, which draws it
  bottom right, a tenth of the width, on a light shadow), and **every home put
  in use until then is made again**: from the driver's own photo, or, of one
  Marketing brought itself, from the version it has. Until then they go out
  without a logo.
- **No *Edit* on a photo yet.** Loo, 1 January in the evening: before *Use* is
  pressed, Marketing can edit the photo by hand — cover a printed address or a
  map —, so that no AI has to look. Until it is there, a photo that shows an
  address is *Don't use*. It comes before the ERP's switch is opened.

## Found — while every page got a tool of the AI connector (2026-12-26)

Seen while the tools were checked against the pages; the tools say them as the
pages do, or point to the page that has it right. None is fixed: the owner picks.

**Money**
- **Receipt's headline is short of the loan money.** *Total received · <month>*
  adds only `paid` rows (`hub-ledger.ts` › `heroAmount`), and a loan repayment
  or a fund in is `received` (`lib/receipt-extras.ts`): December 2026 left out
  RM 225,601.22. The list under it has them.
- **Loan Aging lists nothing late for a deal without a fixed schedule**
  (compounding, no fixed term): their balance alone. Repayment Schedule and the
  Overview do count them late.
- **Repayment Schedule › By company** shows *Principal repaid early* that nobody
  repaid, for compounding deals: the month's opening is taken as 0.
- **Fund Summary disagrees with the Overview:** its Venture Pool figure, *Loans
  Outstanding* (the original principal, not what is still owed), and *Dept Pool
  (Marketing)*, which is every department's pool.
- **OPEX and Statements' payroll basis differ for November 2026** (Revenue most,
  Marketing and IT a little). Why was not looked into.

**Approvals**
- The queue lists salary vouchers to every queue reader; the request's own page
  refuses them. And `resolveLiveApprovalAmounts` puts every id in one `.in()`.
- A request rejected by voiding its voucher is in neither list (21 of them).

**CRM and Lead View** (Kaiyee's code)
- Lead View's ad spend is read from Meta only when somebody with Manage opens
  Performance Overview: it stood at 10 December on the 26th.
- Lead View › Insight › *Where customers drop off* matches a step by its exact
  English words: one with `{name}`, or sent in Chinese, counts 0.
- Lead View › Leads stops at 5,000 without saying so (December had 5,005).
- Two templates only a follow-up sends read *Not used yet*; the audit logs of
  Lead View (rules by ad number, steps) and of the CRM (appointments with no
  time or showroom) show raw data.
- Showroom visits from the Google Sheet sync: 26 of 500 have garbled Chinese.

**Marketing**
- Tracking's on-time figure and *Waiting for PIC* use the UTC day; My Space's
  count beside its name probably misses approvals.

**Revenue**
- Comm Cal's front card reads *Not computed* though people are paid by closes; a
  September `comm_runs` row is left over from before them.
- `[period]/export/route.ts` keeps its own copy of where a bill came from
  (`lib/commission/row-origin.ts` has it now).

**HR**
- Director Salary › Submission prints double brackets.

## Owed — Supabase Storage's old copies, after the move to R2 (2026-10-23)

Every bucket's files moved to Cloudflare R2 on 2026-10-23 (#633, #635, #638;
`.claude/rules/portal-wide/storage.md`). Storage still holds the 261 old copies
and its 34 policies, kept as the fallback until the owner says to delete them
(about two weeks, ~2026-11-06). Before deleting:
- look for a link still naming Storage's address in `crm_auto_replies.settings`
  (`….supabase.co/storage/v1/object/public/…`) — an auto-reply page left open
  over the move saves its old set back — and point it at `cdn.houzsventure.com`;
- run `scripts/storage-to-r2.mjs --all --apply` and the move migrations'
  `INSERT … SELECT` once more: a browser still on a pre-#633 bundle uploads
  straight to Storage, and that file needs its bytes and its row in R2.

## Owed — the CRM's one upload that still passes through a Server Action (2026-10-23)

Every portal page that handed a file to a Server Action (4 MB body) now sends it
ahead to the sender's own folder of `uploads` first (mig `20261024006800`,
`.claude/rules/portal-wide/storage.md` › A FILE SENT AHEAD). One is left, in the
CRM, which is Kaiyee's code: a showroom photo (`member/crm-actions.ts`,
`ROOM_PHOTO_BYTES` 4 MB — WhatsApp takes no picture past 5 MB anyway). Kaiyee
was told; `stageInto` (browser) and `formFile` (action) are the two calls if he
wants it to go ahead too.

## Owed — the React Compiler's lint rules (2026-10-21)

The move to Next 16 brought eslint-plugin-react-hooks 7, whose recommended set
adds the React Compiler's checks as errors: 1,157 on the day (`refs` 849,
`set-state-in-effect` 193, `preserve-manual-memoization` 46, `immutability` 26,
`static-components` 17, `purity` 11, `error-boundaries` 10, `globals` 5), and
not one from a rule Next 15's lint asked. They are off in `eslint.config.mjs`,
so lint asks what it asked before. Some may name real bugs (a setState in an
effect re-renders twice; a ref read during render shows a stale value). Take
them on rule by rule, smallest first, only if the React Compiler is wanted —
it is not on (`reactCompiler` unset).

## Owed — Dependabot alerts (2026-10-21)

GitHub's Dependabot alerts are off on the repo (`vulnerability-alerts`
answers 404), so nothing names a published hole in a dependency — `next`
included. The user, asked the same day: not now. Until then, `npm audit
--omit=dev` is the check (only what the site runs; 2026-10-21 after the
fixes: 0 critical — what was left was pdf2json's bundled @xmldom/xmldom and
mammoth's CLI-only argparse / sprintf-js, never reached by the browser-side
previews). 2026-11-29: it finds 0, after Next.js 16.4.6 (#1184) and pdf2json
4.1.1 (`src/lib/pdf2json-version.test.ts` says why that version).
- **xlsx comes from SheetJS's CDN** (#604) and npm audit still checks it: it
  matches by name and version, wherever the tarball came from — checked the
  same day, a CDN-installed 0.20.1 is reported (GHSA-5pgg-2g8v-p4x9, high),
  0.20.3 is not. What npm cannot do is move it: `npm audit fix` and
  `npm update` never pick a newer CDN release. When an advisory names it, find
  the fixed release at cdn.sheetjs.com and change the URL in package.json
  (`src/lib/xlsx-version.test.ts` keeps it on the CDN). The same answer
  without npm: `gh api "/advisories?ecosystem=npm&affects=xlsx@0.20.3"`.

## Found — dates that follow the server's locale and time zone (2026-10-21)

Both seen while checking xlsx 0.20.3 (neither comes from it; production is
right today only because Vercel runs in UTC with a US locale):
- **Fund Summary's Excel prints a maturity date the US way**:
  `reports/fund-summary/export/_format/xlsx.ts:37` writes
  `new Date(…).toLocaleDateString()` with no locale, so production's file reads
  `6/15/2030` for 15 June (`15/06/2030` on a Malaysian PC). The portal's own
  format (DESIGN.md › Date format) would say `15 Jun 2030`.
- **Reconciliation reads an Excel statement's dates by the server's clock**:
  with `cellDates: true` xlsx builds each date at the server's local midnight
  and `lib/bank-recon.ts › parseDate` takes its UTC parts — right on a UTC
  server, a day early on a UTC+8 one (1 Oct read as 30 Sep, xlsx 0.18.5 and
  0.20.3 alike). Only a server run in Malaysian time is hit (local dev); reading
  the serials with `cellDates: false`, as the InfoTech and ERP imports do,
  would end it.

## Owed — fairs by organiser, the rest (2026-11-13)

Shipped: two organisers at one place on the same days are two fairs
(`.claude/rules/revenue/comm-cal.md` › TWO ORGANISERS AT ONE PLACE ARE TWO
FAIRS), and a standing booth ranked in the Arena weekend by weekend
(`revenue-app.md` › A BOOTH OPEN SEVERAL WEEKENDS IS RANKED WEEKEND BY
WEEKEND, 2026-11-14). Still owed:
- **HR's Brand weeks foot lists a standing booth's unmatched names in its
  first month only.** `member_admin_brand_weeks.unlisted` reads the booths
  OPENING in the month's weekends; *Dexon*, listed at the 2990s booth and
  matched to nobody, is said on October's grid and not on November's.
- **The guess does not read the bill's brand.** A bill the ERP names no fair on
  is guessed by place and day (`venue_event_for_order`): two fairs open on the
  day → the shorter. A 2990s bill written during another organiser's fair at
  its hall, with no fair picked in the ERP, is read at that fair until HR pins
  it. Every bill at the two fairs split on 2026-11-14 names its fair.
- **One organiser per place and month in `revenue_month_orders`.** Its
  `organizer` is the earliest fair's at the place that month — only the
  fallback for a bill no fair claims (Comm Cal's lists and the bill page read
  the bill's own fair first).

## Owed — sub-departments per person (2026-10-16)

The owner: permission ticked "按 sub-department" on the CRM and the Revenue
team's tabs; default = what a person handles. Shipped: the reach, the CRM (in
the database), the Revenue pages and sidebars (in the app), the person window's
pills (`.claude/rules/portal-wide/permissions.md` › SUB-DEPARTMENTS PER PERSON).
The owner, asked about the first two below: "4 先不做" (2026-10-16) — not now.
Build the data's before anybody is narrowed on a Revenue page.
- **The Revenue pages' data in the database.** `comm_*` / `sales_*` rows are
  still opened by the Revenue cells alone: somebody narrowed to Fair is kept
  off IR's pages but could read IR's rows through the API. Needs a RESTRICTIVE
  policy per table keyed by its sub-department (scheme → sub, batch → sub,
  order → batch, run → sub) asking the `comm_cal` / `sales_groups` / `rules`
  reach, without slowing the month's runs. Nobody is narrowed today.
- **The Revenue app's director scope** (`member_director_scheme` and the
  `member_*` readers that call it) follows `comm_sub_department_directors`, not
  the ticks: ticking IR for KRIS opens IR's CRM, not IR's team in his app.
- **Others' lists in the CRM** (`crm_role_of`) still read the structure: an IR
  salesperson held back from IR is out of the CRM but still assignable.

## Owed — 2990s' own KPI items, the rest (2026-11-12)

Shipped: the items, the run, Comm Cal's month and bill page
(`.claude/rules/revenue/comm-cal.md` › 2990s' OWN KPI ITEMS), the Revenue
app's KPI readings (`revenue-app.md` › 2990s' OWN KPI ITEMS COUNT IN THE APP),
Rules › KPI items editing a brand's items (`comm-cal.md` › A BRAND'S OWN
KPI ITEMS ARE EDITED ON RULES), items of every kind picked as Fair's — a SKU,
a model, a compartment, a special, a fabric series — what the bill charged
coming off, no cost (`comm-cal.md` › 2990s' OWN KPI ITEMS ARE PICKED AS
FAIR'S, 2026-11-14, which ended the cost and corner cost of 2026-11-13 / -14),
and My team's KPI hit and the Championship's threshold reading Fair's own
units (`revenue-app.md` › ONE FIGURE, TWO LADDERS — live from 2026-11-13, when
the owner switched Fair's KPI on; split 2026-11-14). Still owed:
- **A brand's item cannot be renamed in place.** The writer keeps an item's
  name through a change; Rules renames by taking the item off and adding it
  again under the new name, in one Save. A rename of its own needs
  `catalogue_save_kpi_items` to take a change's `label`.
- **The two dead cost columns.** `comm_kpi_items.cost_amount` and
  `corner_cost_amount` (with `kpi_item_cost_in_range`, `kpi_item_cost_is_a_brands`,
  `kpi_item_corner_cost_in_range`, `kpi_item_corner_cost_is_a_brands`) are no
  longer read or written since `20261114230000` and are NULL everywhere; they
  stayed because the build before it still named them. Drop them in a
  migration of their own once nothing deployed reads them (`KPI_ITEM_COLUMNS`
  no longer does).
- **The app's Commission scheme sheet says nothing of a brand on its own
  scheme.** Profile › Commission scheme lists the member's rate and each
  brand's margin ladder. For 2990s it should say the rate their rung pays on a
  2990s bill — the rung the MONTH resolves under a variable rate
  (`brandRateOf` over the engine's answer, not the membership's rate) — and the
  brand's KPI items (bonus a unit, tiers). My income already shows each 2990s
  bill at what it paid.
- **The KPI footnotes speak of Fair's items only.** Insight › KPI items and
  the Arena's KPI board end *…including eligible giveaway items*
  (`KpiPage.tsx`, `arena-model.ts`). True of the sub-department's own items; a
  brand's own count wherever the sofa names them, charged or not. Reword once
  a month can hold both.

## Owed — Revenue Director (2026-09-11)

- **The CEO above the directors.** The user: "Revenue Director 上面就是
  CEO（CEO 部分后续再处理）". Today a director reports to nobody on the
  People chart (`company-chart-structure.ts` / `TeamOrgChart.tsx` draw real
  lines only, "without inventing a CEO"). When the CEO layer comes: a `titles`
  flag or a company-level row above `is_department_head`, drawn above every
  director on People, and nothing on Revenue (no override, no rank there
  either).
- **FAA.** The user named FAIR / FAA as the sub-departments reporting to Chris
  and Peter. Only Fair and IR exist; when FAA is created, add its directors on
  its Team tab (Reports to) — nothing else is needed.
- **The person card on People Management** (`card-actions.ts`) still shows
  only `reports_to` under *Reports to*; the derived director line is drawn on
  the two charts and the two tables, not there yet.

## Owed — IR commission data sources (2026-09-11)

- **Recurring subsidy Claims and the other later-batch data sources.** IR's
  progressive expansion shipped in PR #82 (migration
  `20260911060000_progressive_ir_direct_lines.sql`); the statement shows the
  car/property subsidy *cap* only. The recurring subsidy Claims and the other
  data sources the commission spec documents for later batches
  (`docs/module-spec-revenue-commission.md` §15) are still separate follow-up
  work.

---

## Low urgency

- [ ] **Multi-currency support.** The portal is MYR-only. HOUZS expansion to
  SG/TH needs this. _Effort: L. Source: CEO Exp 7 (2026-04-09 autoplan)._
- [ ] **Complex animations / page transitions.** Add sparingly later. _Effort:
  S. Source: Design Pass 4._

---

## Approvals and vouchers

- [ ] **One request-type label map.**
  - **What:** The queue and the dashboard name a request through
    `requestTypeLabel` (`src/lib/approval-queue.ts`), but
    `src/app/(portal)/approvals/[id]/page.tsx` keeps its own
    `formatRequestType` map for its eyebrow.
  - **Why:** Adding a new `request_type` means editing both; easy to miss one
    and render a raw `hr_opex` in one view but a label in the other.
  - **Depends on:** nothing.
- [ ] **Voucher PDF generation planning doc (Phase B).**
  - **What:** Design document for auto-generating canonical supporting PDFs
    per voucher_type — payroll summary, payslip, invoice copy, loan memo,
    claim form.
  - **Why:** The Principal's "every voucher must carry supporting docs" rule is
    enforced by Finance uploading manually (the approval page still says "Ask
    Finance to attach supporting docs before approving"). Auto-generation
    closes the gap and makes Phase C (a DB trigger enforcing ≥1 attachment)
    realistic.
  - **Context:** Memory `project_voucher_attachments_pending.md` has the
    voucher_type → PDF mapping table. This TODO is to expand it into a real
    design doc with lib choice + trigger semantics + template guidelines.
  - **Depends on:** real-world feedback from Finance/Principal on what's
    missing.

---

## Money paths not yet atomic or self-consistent

- [ ] **Align statutory-lookup B+K wage basis with engine `offsetBkRatio`.**
  - **What:** `src/app/(portal)/director-salary/actions.ts` (the
    `payrollBkWages` / `invoiceBkWages` lines) computes statutory lookup keys
    using `pool.basicRatio` on `payrollGross / invoiceBase`, but the engine
    (`src/lib/salary.ts`, `offsetBkRatio`) splits the actual `payrollBk/allow`
    using the post-offset `offsetBkRatio = bkShare/afterOffset`. When advance
    offset consumes part of allowance, `offsetBkRatio` > `pool.basicRatio`.
  - **Why:** Effect is small (WL example on 2026-05 test: statutory-lookup basis
    8,063.90 vs stored `payroll_bk=8,961.67`) and does NOT cause journal drift —
    component totals are self-consistent within the stored row. But the
    "lookup wage" and the "reported wage" are off by a slice when advance
    offset fires.
  - **Cons:** Requires restructuring `actions.ts` to compute statutory
    deductions from `offsetBkRatio` post-engine, not pre-engine from
    `pool.basicRatio`.
  - **Context:** vp-e2e-role-auditor 🟢 GREEN verdict on 2026-04-25, finding #3.
- [ ] **Inter-billing settlement is not transactionally atomic**
  (`src/app/(portal)/payments/actions.ts`, `createPaymentVoucher`).
  - **What:** An inter-billing settlement performs sequential non-transactional
    Supabase inserts: voucher → receiving `np_in` (adjustPool) → paying
    `inter_billing_out` dept_pool → `role='mirror'` payment_voucher_sources →
    invoice status. As of `9f2c1a6` the paying-side `inter_billing_out` insert
    (and its paying-dept resolution) FAIL LOUD (throw) instead of silently
    swallowing — so a failure is detectable, the invoice stays
    `issued`/retryable, and no mirror row is written. But the receiving-side
    `np_in` (committed earlier in the sequence) is left orphaned without its
    paired `inter_billing_out` until the settlement is retried/reconciled.
  - **Fix:** Wrap the whole inter-billing credit branch (np_in +
    inter_billing_out + mirror + invoice-status) in a single Postgres
    transaction — realistically a `SECURITY DEFINER` RPC, since the Supabase JS
    client has no client-side tx.
  - **Why deferred:** Fail-loud (9f2c1a6) already stops the silent-wrong-books
    failure mode (the production bug: HV-INV-202605-0004/0005 settled,
    receiving np_in + mirror committed, paying HR/Director Office never
    debited, zero error — backfilled manually 2026-05-18). Full atomicity
    touches the whole write path + RLS/trigger surface
    (`check_dept_pool_sufficient`, `pvs_enforce_sum_matches_voucher`).
  - **Context:** Found via systematic-debugging audit 2026-05-18.

---

## Compliance / Legal (NOT engineering tasks — route to Principal)

- [ ] **Malaysian tax agent + company secretary sign-off before go-live.** Check:
  - Companies Act 2016 s.224 — intercompany loans need formal director approval
  - ITA s.140 — thin capitalization / transfer pricing compliance
  - Bank Negara Malaysia Financial Services Act 2013 — is "savings + lending at spread" considered deposit-taking?
  - LHDN transfer pricing documentation — are the loan rates arm's length?
  - PDPA — employee PII handling, retention, subject-access-request process
  - Withholding tax treatment on interest payments to related parties
  - Overdue penalty enforceability between sister companies (risk of LHDN recharacterization as profit-shifting)
- [ ] **Add "legal sign-off required" gate to CLAUDE.md** so development cannot go live without compliance check.
