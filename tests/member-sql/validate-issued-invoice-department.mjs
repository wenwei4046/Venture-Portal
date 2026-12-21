// Local PostgreSQL regression for 20261221060000 (2026-12-21 — the user: "帮我改成 issue 后也可以直接换部门"). The
// function is RUN here: production's own bodies of amend_issued_invoice (address-invoice-production.sql + the one
// statement 20261020234000 swapped in, md5-checked) and post_journal_entry (loan-repayment-production.sql + its
// numbering, 20261215233000), over stand-in tables; the migration applied VERBATIM. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (promise, pattern, what) => { await assert.rejects(promise, err => pattern.test(String(err.message)), what); checks++ }

const HC = '00000000-0000-0000-0000-0000000000c1', CAR = '00000000-0000-0000-0000-0000000000c2'
const HR = '00000000-0000-0000-0000-0000000000d1', FIN = '00000000-0000-0000-0000-0000000000d2', VO = '00000000-0000-0000-0000-0000000000d3'

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-00000000000a'::uuid $$;
  create type public.gl_segment as enum ('treasury','marketing','hr','finance','director_office','corporate','unallocated');
  create type public.billing_mode as enum ('marketing_project','hr_attribution','payroll_consolidated');
  create type public.billable_to_kind as enum ('subsidiary','director','dept_pool','freetext');
  create type public.user_role as enum ('principal','finance');
  create table public.users (id uuid primary key, email text);
  create table public.departments (id uuid primary key, name text not null, segment_key text);
  create table public.chart_of_accounts (code text primary key, type text not null);
  create table public.invoices (id uuid primary key default gen_random_uuid(), invoice_no text, status text not null default 'issued',
    period_month date, billing_mode public.billing_mode, category_code text, base_amount numeric, total_amount numeric, invoice_date date,
    due_date date, description text, reference_no text, billable_to_type public.billable_to_kind, company_id uuid,
    billable_to_department_id uuid, billable_to_freetext_name text, billable_to_freetext_address text, billable_to_freetext_phone text,
    billable_to_freetext_email text, settlement_voucher_id uuid);
  create table public.invoice_lines (id uuid primary key default gen_random_uuid(), invoice_id uuid, line_no int, description text,
    amount numeric, category_code text, segment text);
  create table public.payment_vouchers (invoice_id uuid, direction text, status text, amount numeric);
  create table public.credit_notes (invoice_id uuid, status text, amount numeric);
  create table public.period_locks (period_month date, is_locked boolean);
  create table public.access_log (user_id uuid, user_email text, user_role public.user_role, action text, resource_type text, resource_id text, metadata jsonb);
  create table public.journal_entries (id uuid primary key default gen_random_uuid(), entry_no varchar unique, transaction_date date not null,
    period_month date not null, description text not null, reference_type text, reference_id uuid, total_amount numeric(15,2) not null,
    is_reversed boolean not null default false, reversed_by_id uuid, segment public.gl_segment, created_by uuid not null);
  create table public.journal_lines (id uuid primary key default gen_random_uuid(), entry_id uuid not null references public.journal_entries(id),
    account_code text not null, debit numeric(15,2), credit numeric(15,2), description text,
    check ((debit is null) <> (credit is null)));
  create function public.current_user_role() returns public.user_role language sql as $$ select 'finance'::public.user_role $$;
  create function public.has_any_action(text[]) returns boolean language sql as $$ select true $$;
  create function public.tab_write_guard(text[], text[]) returns void language sql as $$ select $$;
  create function public.derive_journal_segment(p_t text, p_id uuid) returns public.gl_segment language sql as $$
    select case billing_mode when 'marketing_project' then 'marketing' when 'hr_attribution' then 'hr' else 'corporate' end::public.gl_segment
      from public.invoices where id = p_id $$;
  insert into public.departments values ('${HR}', 'HR', 'hr'), ('${FIN}', 'Finance', 'finance'), ('${VO}', 'Venture Office', null);
  insert into public.chart_of_accounts values ('3031','asset'), ('3032','asset'), ('3073','asset'), ('5018','revenue'), ('9091','expense'),
    ('9052','expense'), ('9053','expense'), ('9056','expense');
`)

// ── Production's bodies ─────────────────────────────────────────────────────────────────────────────────────────
const loans = await text('./loan-repayment-production.sql')
const from = loans.search(/CREATE OR REPLACE FUNCTION public\.post_journal_entry\(/i)
const to = loans.indexOf('$function$', loans.indexOf('$function$', from) + 10) + 10
await db.exec(`${loans.slice(from, to)};`)
await db.exec(await text('../../supabase/migrations/20261215233000_journal_number_by_prefix.sql'))
await db.exec(await text('./address-invoice-production.sql'))
await db.exec(await text('../../supabase/migrations/20261020234000_address_invoice_bill_to.sql'))
const md5 = async () => (await q(`select md5(prosrc) m from pg_proc where proname = 'amend_issued_invoice'`))[0].m
check(await md5(), '1384f41374083afc029cd0891b18f325', "production's amend_issued_invoice, as it was read on 2026-12-21")

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
let n = 0
const post = async (id, date, segment, lines) =>
  q(`select post_journal_entry($1::date, 'issued', 'invoice', $2, auth.uid(), $3::jsonb, $4::gl_segment)`, [date, id, JSON.stringify(lines), segment])
const COST = { [HR]: ['9053', 'hr'], [FIN]: ['9052', 'finance'], [VO]: ['9056', 'corporate'] }
/** An invoice issued as approveInvoice does: the income entry, and a department's cost entry. */
const issue = async (to, { amount = 400, cost = null } = {}) => {
  const dept = COST[to] ? to : null
  const [{ id }] = await q(`insert into invoices (invoice_no, period_month, billing_mode, total_amount, base_amount, invoice_date, billable_to_type, company_id, billable_to_department_id)
    values ($1, '2026-11-01', 'marketing_project', $2, $2, '2026-11-23', $3, $4, $5) returning id`,
    [`INV-${++n}`, amount, dept ? 'dept_pool' : 'subsidiary', dept ? null : to, dept])
  await q(`insert into invoice_lines (invoice_id, line_no, description, amount, category_code) values ($1, 1, 'Kit', $2, '5018')`, [id, amount])
  const ar = dept ? '3073' : '3031'
  await post(id, '2026-11-23', 'marketing', [{ account_code: ar, debit: amount }, { account_code: cost ?? '5018', credit: amount }])
  if (dept) await post(id, '2026-11-23', COST[dept][1], [{ account_code: cost ?? COST[dept][0], debit: amount }, { account_code: '3073', credit: amount }])
  return id
}
const amend = (id, to, { amount = 400, date = '2026-11-23', expense, account = '5018' } = {}) => {
  const dept = COST[to] ? to : null
  const ar = dept ? '3073' : to === CAR ? '3032' : '3031'
  const header = { period_month: `${date.slice(0, 7)}-01`, billing_mode: 'marketing_project', total_amount: amount, invoice_date: date,
    billable_to_type: dept ? 'dept_pool' : 'subsidiary', company_id: dept ? null : to, billable_to_department_id: dept }
  const cost = expense === undefined ? (dept ? { lines: [{ account_code: COST[dept][0], debit: amount }, { account_code: '3073', credit: amount }] } : null) : expense
  return q(`select amend_issued_invoice($1, $2::jsonb, $3::jsonb, $4::jsonb, 'wrong payer') r`, [id, JSON.stringify(header),
    JSON.stringify([{ description: 'Kit', amount, category_code: account }]),
    JSON.stringify({ transaction_date: date, lines: [{ account_code: ar, debit: amount }, { account_code: account, credit: amount }], ...(cost ? { expense: cost } : {}) })])
}
/** The live books of an invoice: [entry_no, segment, date, account, debit − credit]. */
const books = id => q(`select e.entry_no no, e.segment::text seg, e.transaction_date::text d, l.account_code acc, (coalesce(l.debit,0) - coalesce(l.credit,0))::float net
  from journal_entries e join journal_lines l on l.entry_id = e.id where e.reference_id = $1 and not e.is_reversed order by e.entry_no, l.account_code`, [id])
const rows = async id => (await books(id)).map(r => [r.no, r.seg, r.acc, r.net])
const party = async id => (await q(`select billable_to_type::text t, company_id c, billable_to_department_id d from invoices where id = $1`, [id]))[0]

// ── Before: refused ─────────────────────────────────────────────────────────────────────────────────────────────
const old = await issue(HR)
await refuses(amend(old, HC), /posted 2 journal entries/, "before: a department's invoice was refused")

await db.exec(await text('../../supabase/migrations/20261221060000_issued_invoice_changes_department.sql'))
const migrated = await md5()
await db.exec(await text('../../supabase/migrations/20261221060000_issued_invoice_changes_department.sql'))
check(await md5(), migrated, 'a second run changes nothing')

// ── Company → company: as before ────────────────────────────────────────────────────────────────────────────────
const a = await issue(HC)
const [first] = await books(a)
await amend(a, CAR)
check(await rows(a), [[first.no, 'marketing', '3032', 400], [first.no, 'marketing', '5018', -400]], 'a company for a company: one entry, its number kept')

// ── Company → department ────────────────────────────────────────────────────────────────────────────────────────
await amend(a, HR, { amount: 500 })
const billed = await rows(a)
check(billed.map(r => r.slice(1)), [['marketing', '3073', 500], ['marketing', '5018', -500], ['hr', '3073', -500], ['hr', '9053', 500]], "HR billed: the income corrected, HR's cost posted in HR's segment")
check(billed[0][0], first.no, 'the income entry keeps its number')
check(await party(a), { t: 'dept_pool', c: null, d: HR }, 'and it bills HR')
const costNo = billed[2][0]

// ── Department → department, and a date moved ───────────────────────────────────────────────────────────────────
await amend(a, FIN, { amount: 500, date: '2026-12-05' })
check(await rows(a), [[first.no, 'marketing', '3073', 500], [first.no, 'marketing', '5018', -500], [costNo, 'finance', '3073', -500], [costNo, 'finance', '9052', 500]], 'HR → Finance: both entries corrected in place')
check([...new Set((await books(a)).map(r => r.d))], ['2026-12-05'], 'both follow the invoice date')
await amend(a, VO, { amount: 500 })
check((await rows(a)).slice(2).map(r => r.slice(1)), [['corporate', '3073', -500], ['corporate', '9056', 500]], 'Venture Office, with no segment of its own, costs the corporate one')

// ── Department → company ────────────────────────────────────────────────────────────────────────────────────────
await amend(a, HC, { amount: 500 })
check(await rows(a), [[first.no, 'marketing', '3031', 500], [first.no, 'marketing', '5018', -500]], 'back to a company: the cost entry is out of the books')
check(await party(a), { t: 'subsidiary', c: HC, d: null }, 'and it bills the company')
const pair = await q(`select e.entry_no no, r.entry_no other from journal_entries e join journal_entries r on r.id = e.reversed_by_id where e.reference_id = $1 and e.is_reversed order by 1`, [a])
check(pair.length === 2 && pair.some(p => p.no === costNo) && pair[0].other === pair[1].no && pair[1].other === pair[0].no, true, 'its number is kept, paired with its reversal')
check((await q(`select l.account_code acc, sum(coalesce(debit,0) - coalesce(credit,0))::float net from journal_lines l join journal_entries e on e.id = l.entry_id where e.reference_id = $1 and e.is_reversed group by 1 order by 1`, [a])).map(r => r.net), [0, 0], 'the pair nets to nothing')
await amend(a, HR, { amount: 500 })
check((await rows(a)).length, 4, 'and a department may be billed again')

// Its cost told apart even when the income line is itself a cost account (utilities shared out: 9091 on both sides).
const w = await issue(HR, { cost: '9091' })
await amend(w, FIN, { account: '9091', expense: { lines: [{ account_code: '9091', debit: 400 }, { account_code: '3073', credit: 400 }] } })
check((await rows(w)).map(r => r.slice(1)), [['marketing', '3073', 400], ['marketing', '9091', -400], ['finance', '3073', -400], ['finance', '9091', 400]], 'the income and the cost entries are not mixed up')

// ── Refused, and nothing written ────────────────────────────────────────────────────────────────────────────────
const whole = async id => [await books(id), await party(id)]
const refusedAsItWas = async (id, promise, pattern, what) => {
  const was = await whole(id)
  await refuses(promise(), pattern, what)
  check(await whole(id), was, `${what} — nothing changed`)
}
const c = await issue(HC)
await refusedAsItWas(c, () => amend(c, HR, { expense: null }), /cost entry is missing/, 'a department without its cost')
await refusedAsItWas(c, () => amend(c, HR, { expense: { lines: [{ account_code: '9053', debit: 300 }, { account_code: '3073', credit: 300 }] } }), /does not match the invoice total/, 'a cost short of the total')
await refusedAsItWas(c, () => amend(c, CAR, { expense: { lines: [] } }), /Only a department/, "a company's invoice with a cost")
await q(`insert into payment_vouchers values ($1, 'credit', 'paid', 100)`, [c])
await refusedAsItWas(c, () => amend(c, HR), /Money has been received/, 'part paid')
const cn = await issue(HC)
await q(`insert into credit_notes values ($1, 'draft', 50)`, [cn])
await refusedAsItWas(cn, () => amend(cn, HR), /credit note/, 'a credit note on it')
const paid = await issue(HR)
await q(`update invoices set status = 'paid_via_netting' where id = $1`, [paid])
await refusedAsItWas(paid, () => amend(paid, HR), /void its receipt first/, "a department's, settled")
const roll = await issue(HR)
await q(`update invoice_lines set segment = 'hr' where invoice_id = $1`, [roll])
await refusedAsItWas(roll, () => amend(roll, FIN), /each a department''?s own/, 'payroll consolidated')
const locked = await issue(HR)
await q(`insert into period_locks values ('2026-11-01', true)`)
await refusedAsItWas(locked, () => amend(locked, FIN, { date: '2026-12-01' }), /closed/, 'its month closed')

console.log(`validate-issued-invoice-department: ${checks} checks passed`)
