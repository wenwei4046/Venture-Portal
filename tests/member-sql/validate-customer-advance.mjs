// Local PostgreSQL regression for 20261222030000 (2026-12-22, a customer's advance knocked off its invoices later —
// the user: "我想先记录先，到时开单了knock off"; "我到时开的单看你会多会少过advance的钱哦"). Stand-in tables with the
// columns the functions read; production's mark_invoice_paid_on_voucher_insert (md5-checked) runs beside it; the
// migration is applied VERBATIM. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (sql, params, pattern, what) => {
  await assert.rejects(q(sql, params), err => pattern.test(String(err.message)), what)
  checks++
}

// production's reverse_voucher_pool_rows body, as read 2026-12-22 (md5-checked below)
const REVERSE_BODY = `
DECLARE
    v_user  uuid;
    v_count integer := 0;
    r       RECORD;
BEGIN
  PERFORM public.tab_write_guard(ARRAY['/payments', '/payments/[id]', '/receipts'], ARRAY['treasury.void']);
    IF auth.uid() IS NOT NULL AND NOT public.has_any_action(ARRAY['treasury.void']) THEN RAISE EXCEPTION 'reverse_voucher_pool_rows: needs Treasury · Void' USING ERRCODE = '42501';
    END IF;
    IF p_voucher_no IS NULL OR p_voucher_no = '' THEN
        RAISE EXCEPTION 'reverse_voucher_pool_rows: voucher_no is required';
    END IF;
    v_user := auth.uid();

    -- Idempotency: a half-failed void retried later must not double-reverse.
    IF EXISTS (SELECT 1 FROM dept_pools          WHERE description LIKE 'VOID ' || p_voucher_no || ':%')
    OR EXISTS (SELECT 1 FROM venture_pool        WHERE description LIKE 'VOID ' || p_voucher_no || ':%')
    OR EXISTS (SELECT 1 FROM invoice_payout_pool WHERE description LIKE 'VOID ' || p_voucher_no || ':%') THEN
        RAISE EXCEPTION 'reverse_voucher_pool_rows: % already has VOID reversal rows', p_voucher_no;
    END IF;

    -- dept_pools: np_in → void_out; expense_out / inter_billing_out → void_in
    FOR r IN
        SELECT department_id, transaction_type, amount, description
          FROM dept_pools
         WHERE description LIKE 'PV ' || p_voucher_no || ':%'
           AND transaction_type::text IN ('np_in', 'expense_out', 'inter_billing_out')
    LOOP
        INSERT INTO dept_pools (department_id, transaction_type, amount, description, created_by)
        VALUES (
            r.department_id,
            CASE WHEN r.transaction_type::text = 'np_in'
                 THEN 'void_out'::dept_pool_txn_type
                 ELSE 'void_in'::dept_pool_txn_type END,
            r.amount,
            'VOID ' || p_voucher_no || ': reverse ' || r.transaction_type::text,
            v_user
        );
        v_count := v_count + 1;
    END LOOP;

    -- venture_pool: profit_in ↔ expense_out (no approval/sufficiency rules here)
    FOR r IN
        SELECT transaction_type, amount, description
          FROM venture_pool
         WHERE description LIKE 'PV ' || p_voucher_no || ':%'
           AND transaction_type::text IN ('profit_in', 'expense_out')
    LOOP
        INSERT INTO venture_pool (transaction_type, amount, description, reference_table, created_by)
        VALUES (
            CASE WHEN r.transaction_type::text = 'profit_in'
                 THEN 'expense_out'::hv_fund_txn_type
                 ELSE 'profit_in'::hv_fund_txn_type END,
            r.amount,
            'VOID ' || p_voucher_no || ': reverse ' || r.transaction_type::text,
            'payment_vouchers',
            v_user
        );
        v_count := v_count + 1;
    END LOOP;

    -- invoice_payout_pool: accumulate ↔ release (release needs approval meta)
    FOR r IN
        SELECT transaction_type, amount, description
          FROM invoice_payout_pool
         WHERE description LIKE 'PV ' || p_voucher_no || ':%'
           AND transaction_type::text IN ('accumulate', 'release')
    LOOP
        IF r.transaction_type::text = 'accumulate' THEN
            INSERT INTO invoice_payout_pool (transaction_type, amount, description, release_approved_by, release_approved_at)
            VALUES ('release', r.amount, 'VOID ' || p_voucher_no || ': reverse accumulate', v_user, NOW());
        ELSE
            INSERT INTO invoice_payout_pool (transaction_type, amount, description)
            VALUES ('accumulate', r.amount, 'VOID ' || p_voucher_no || ': reverse release');
        END IF;
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
`

const FINANCE = '00000000-0000-0000-0000-0000000000aa'
const HOOKKA = '00000000-0000-0000-0000-00000000c036'
const CARRES = '00000000-0000-0000-0000-00000000c033'
const HL = '00000000-0000-0000-0000-0000000000b1'

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select '${FINANCE}'::uuid $$;
  create type public.payment_voucher_status as enum ('draft', 'pending_approval', 'approved', 'paid', 'voided');
  create type public.payment_voucher_type as enum ('loan_repayment', 'billing_payment', 'claim_payout', 'expense', 'internal_transfer',
    'salary_payout', 'other', 'receive_payment', 'payroll_bank_transfer', 'loan_disbursement');
  create type public.invoice_status as enum ('draft', 'issued', 'paid', 'paid_via_netting', 'voided');
  create type public.billable_to_kind as enum ('subsidiary', 'director', 'dept_pool', 'freetext');
  create table public.period_locks (period_month date primary key);
  create function public.is_period_locked(p_date date) returns boolean language sql stable as
    $$ select exists (select 1 from public.period_locks where period_month = date_trunc('month', p_date)::date) $$;
  create table public.invoices (id uuid primary key default gen_random_uuid(), invoice_no varchar, company_id uuid,
    billable_to_type public.billable_to_kind not null, billable_to_freetext_name text, total_amount numeric(15,2) not null,
    status public.invoice_status not null default 'issued');
  create type public.dept_pool_txn_type as enum ('np_in', 'expense_out', 'inter_billing_out', 'void_in', 'void_out', 'jv_in', 'jv_out');
  create type public.hv_fund_txn_type as enum ('profit_in', 'expense_out', 'fund_in', 'fund_out', 'loan_repayment_in');
  create type public.invoice_pool_txn_type as enum ('accumulate', 'release');
  create table public.departments (id uuid primary key default gen_random_uuid(), name text not null, segment_key text);
  insert into public.departments (name, segment_key) values ('HR', 'hr'), ('Finance', 'finance'), ('Marketing', 'marketing'),
    ('Director Office', 'director_office'), ('Venture Office', null);
  create table public.dept_pools (id uuid primary key default gen_random_uuid(), department_id uuid not null, transaction_type public.dept_pool_txn_type not null,
    amount numeric(15,2) not null check (amount > 0), period_month date, description text, approval_id uuid, created_by uuid, created_at timestamptz default now(),
    constraint expense_has_approval check (transaction_type <> 'expense_out' or approval_id is not null));
  create table public.venture_pool (id uuid primary key default gen_random_uuid(), transaction_type public.hv_fund_txn_type not null,
    amount numeric(15,2) not null check (amount > 0), description text, reference_table text, created_by uuid, created_at timestamptz default now());
  create table public.invoice_payout_pool (id uuid primary key default gen_random_uuid(), transaction_type public.invoice_pool_txn_type not null,
    amount numeric(15,2) not null check (amount > 0), description text, release_approved_by uuid, release_approved_at timestamptz);
  create function public.tab_write_guard(text[], text[]) returns void language sql as $$ select $$;
  create function public.has_any_action(text[]) returns boolean language sql as $$ select true $$;
  create table public.credit_notes (id uuid primary key default gen_random_uuid(), invoice_id uuid, amount numeric(15,2), status text);
  create table public.payment_vouchers (id uuid primary key default gen_random_uuid(), voucher_no varchar unique,
    voucher_type public.payment_voucher_type not null, status public.payment_voucher_status not null default 'draft',
    amount numeric not null, payee_name text not null, payee_company_id uuid, bank_account_id uuid, reference_type text,
    reference_id uuid, description text not null, notes text, payment_method text not null default 'bank_transfer',
    payment_date date, approved_by uuid, approved_at timestamptz, executed_by uuid, executed_at timestamptz,
    created_by uuid not null, direction text not null default 'debit', invoice_id uuid, target_pool text,
    constraint amount_positive check (amount > 0),
    constraint voucher_requires_bank check (status <> all (array['paid'::payment_voucher_status, 'pending_approval'::payment_voucher_status])
      or coalesce(payment_method, '') = 'netting' or bank_account_id is not null));
  create table public.payment_voucher_sources (id uuid primary key default gen_random_uuid(), voucher_id uuid not null, pool text not null,
    amount numeric(15,2) not null, account_code text);
  -- production's body, as read 2026-12-22
  CREATE FUNCTION public.mark_invoice_paid_on_voucher_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'paid' AND NEW.invoice_id IS NOT NULL THEN
        UPDATE invoices i
        SET status = 'paid'
        WHERE i.id = NEW.invoice_id
          AND i.status IN ('draft', 'issued')
          AND (
            SELECT COALESCE(SUM(pv.amount), 0)
            FROM payment_vouchers pv
            WHERE pv.invoice_id = NEW.invoice_id
              AND pv.direction = 'credit'
              AND pv.status <> 'voided'
          ) >= i.total_amount
             - (
               SELECT COALESCE(SUM(cn.amount), 0)
               FROM credit_notes cn
               WHERE cn.invoice_id = NEW.invoice_id
                 AND cn.status = 'approved'
             )
             - 0.005;
    END IF;
    RETURN NEW;
END;
$$;
  create trigger trg_pv_mark_invoice_paid_on_insert after insert on public.payment_vouchers
    for each row when (new.status = 'paid') execute function public.mark_invoice_paid_on_voucher_insert();
`)
await db.exec('CREATE FUNCTION public.reverse_voucher_pool_rows(p_voucher_no text) RETURNS integer LANGUAGE plpgsql AS $fn$' + REVERSE_BODY + '$fn$')
check((await q(`select md5(prosrc) m from pg_proc where proname = 'reverse_voucher_pool_rows'`))[0].m,
  '44fd710436968d827df7f78744444de1', "production's reverse_voucher_pool_rows (Void's pool reversal), as it was read")
check((await q(`select md5(prosrc) m from pg_proc where proname = 'mark_invoice_paid_on_voucher_insert'`))[0].m,
  '1827dc73728eedfb603ccc29ea0aee0e', "production's mark_invoice_paid_on_voucher_insert, as it was read")

// An advance: Hookka paid 5,000 into Hong Leong on 1 Dec, ahead of its invoices (Create receipt · Advance).
const receipt = async ({ no, amount, payer = 'Hookka', company = HOOKKA, date = '2026-12-01', ref = 'customer_advance', pool = null }) => {
  const id = (await q(`insert into payment_vouchers (voucher_no, voucher_type, direction, status, amount, payee_name, payee_company_id, bank_account_id,
     reference_type, description, payment_date, approved_by, approved_at, executed_by, executed_at, created_by, target_pool)
     values ($1, 'receive_payment', 'credit', 'paid', $2, $3, $4, $5, $6, 'Advance', $7, $8, now(), $8, now(), $8, $9) returning id`,
    [no, amount, payer, company, HL, ref, date, FINANCE, pool]))[0].id
  if (pool) await q(`insert into payment_voucher_sources (voucher_id, pool, amount) values ($1, $2, $3)`, [id, pool, amount])
  return id
}
const venture = amount => JSON.stringify([{ pool: 'venture_pool', amount }])
const invoice = async ({ no, total, type = 'subsidiary', company = HOOKKA, name = null }) =>
  (await q(`insert into invoices (invoice_no, company_id, billable_to_type, billable_to_freetext_name, total_amount) values ($1, $2, $3, $4, $5) returning id`,
    [no, type === 'subsidiary' ? company : null, type, name, total]))[0].id
const status = async id => (await q(`select status::text s from invoices where id = $1`, [id]))[0].s
const knock = (inv, adv, amount, date = '2026-12-22', pools = venture(amount)) =>
  q(`select knock_off_advance($1, $2, $3, $4::date, $5::jsonb) as id`, [inv, adv, amount, date, pools])

const adv = await receipt({ no: 'HV-OR-TEST-0001', amount: 5000 })
const taken = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).slice(0, 7).replace('-', '')
await receipt({ no: `HV-OR-${taken}-0002`, amount: 1, payer: 'Someone', company: null, ref: null })   // count + 1 already taken
const small = await invoice({ no: 'HV-INV-202612-0101', total: 3000 })
const big = await invoice({ no: 'HV-INV-202612-0102', total: 8000 })

// ── Before: no knock-off, and a paid receipt with no bank is refused unless netting ──
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [small, adv], /function knock_off_advance.*does not exist/, 'before: there is no knock-off')

// ── The migration, verbatim ──
await db.exec(await readFile(new URL('../../supabase/migrations/20261222030000_customer_advance_knock_off.sql', import.meta.url), 'utf8'))

check(Number((await q(`select customer_advance_left($1) l`, [adv]))[0].l), 5000, 'a fresh advance has all of it left')

// The invoice is smaller than the advance: paid in full, the rest of the advance stays.
const [{ id: off1 }] = await knock(small, adv, 3000)
const offRow = (await q(`select voucher_no, voucher_type::text t, direction, status::text s, bank_account_id, payment_method, reference_type,
  reference_id, invoice_id, payee_name, payee_company_id, payment_date::text d, description from payment_vouchers where id = $1`, [off1]))[0]
check([offRow.t, offRow.direction, offRow.s, offRow.bank_account_id, offRow.payment_method, offRow.reference_type, offRow.reference_id, offRow.invoice_id, offRow.payee_company_id, offRow.d],
  ['billing_payment', 'credit', 'paid', null, 'advance', 'advance_knock_off', adv, small, HOOKKA, '2026-12-22'], 'the knock-off is a receipt on the invoice — no bank, marked from the advance')
check(/^HV-OR-\d{6}-0003$/.test(offRow.voucher_no), true, 'numbered as the app numbers a receipt — count + 1, the next one up when that is taken')
check(offRow.description, 'Knock off advance HV-OR-TEST-0001 against HV-INV-202612-0101', 'it says which advance and which invoice')
check(await status(small), 'paid', 'the invoice it covers is marked paid')
check(Number((await q(`select customer_advance_left($1) l`, [adv]))[0].l), 2000, '…and the advance has 2,000 left')

// The invoice is bigger than what is left: the advance is used up, the invoice still owes the rest.
await refuses(`select knock_off_advance($1, $2, 2500, '2026-12-22', '[{"pool":"venture_pool","amount":2500}]')`, [big, adv], /has RM 2,000\.00 left/, 'no more than the advance has left')
await knock(big, adv, 2000)
check(await status(big), 'issued', 'a part knock-off leaves the invoice issued')
check(Number((await q(`select customer_advance_left($1) l`, [adv]))[0].l), 0, '…and the advance used up')
await refuses(`select knock_off_advance($1, $2, 1, '2026-12-22', '[{"pool":"venture_pool","amount":1}]')`, [big, adv], /has RM 0\.00 left/, 'a used-up advance takes nothing more')

// A second advance pays the rest — never more than the invoice still owes.
const adv2 = await receipt({ no: 'HV-OR-TEST-0002', amount: 10000, date: '2026-12-10' })
await refuses(`select knock_off_advance($1, $2, 6000.01, '2026-12-22', '[{"pool":"venture_pool","amount":6000.01}]')`, [big, adv2], /HV-INV-202612-0102 still owes RM 6,000\.00/, 'no more than the invoice still owes')
await knock(big, adv2, 6000)
check(await status(big), 'paid', 'the rest knocked off — paid')
await refuses(`select knock_off_advance($1, $2, 1, '2026-12-22', '[{"pool":"venture_pool","amount":1}]')`, [big, adv2], /Only an issued invoice still owed/, 'a paid invoice takes no knock-off')

// Only the same customer's advance, and only on an invoice billed to a customer.
const carres = await invoice({ no: 'HV-INV-202612-0103', total: 1000, company: CARRES })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [carres, adv2], /came from Hookka, not the customer billed on HV-INV-202612-0103/, "another company's invoice refuses")
const dept = await invoice({ no: 'HV-INV-202612-0104', total: 1000, type: 'dept_pool' })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [dept, adv2], /not the customer billed/, 'a department invoice refuses')
const walkIn = await receipt({ no: 'HV-OR-TEST-0003', amount: 800, payer: 'Tan Ah Kow', company: null })
const byName = await invoice({ no: 'HV-INV-202612-0105', total: 500, type: 'freetext', name: '  tan ah kow ' })
await knock(byName, walkIn, 500)
check(await status(byName), 'paid', 'billed by name: the same name (any case, spaces trimmed) knocks off')
const other = await invoice({ no: 'HV-INV-202612-0106', total: 500, type: 'freetext', name: 'Lim' })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [other, walkIn], /not the customer billed/, '…another name does not')

// Not an advance, dates, amounts.
const plain = await receipt({ no: 'HV-OR-TEST-0004', amount: 900, ref: null })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [carres, plain], /not an advance received/, 'an ordinary receipt is no advance')
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-09', '[{"pool":"venture_pool","amount":100}]')`, [carres, await receipt({ no: 'HV-OR-TEST-0005', amount: 300, payer: 'Carres', company: CARRES, date: '2026-12-10' })],
  /cannot be dated before the advance came in \(10 Dec 2026\)/, 'not dated before the advance')
const carresAdv = (await q(`select id from payment_vouchers where voucher_no = 'HV-OR-TEST-0005'`))[0].id
await refuses(`select knock_off_advance($1, $2, 100, (now() + interval '3 days')::date, '[{"pool":"venture_pool","amount":100}]')`, [carres, carresAdv], /cannot be in the future/, 'not in the future')
await refuses(`select knock_off_advance($1, $2, 0, '2026-12-22', '[{"pool":"venture_pool","amount":0}]')`, [carres, carresAdv], /Enter the amount/, 'an amount is needed')
await q(`insert into period_locks values ('2026-12-01')`)
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22', '[{"pool":"venture_pool","amount":100}]')`, [carres, carresAdv], /period of Dec 2026 is locked/, 'not in a locked month')
await q(`delete from period_locks`)

// A credit note counts against what is still owed.
await q(`insert into credit_notes (invoice_id, amount, status) values ($1, 900, 'approved')`, [carres])
await refuses(`select knock_off_advance($1, $2, 200, '2026-12-22', '[{"pool":"venture_pool","amount":200}]')`, [carres, carresAdv], /still owes RM 100\.00/, 'a credit note leaves less owed')
await knock(carres, carresAdv, 100)
check(await status(carres), 'paid', 'what is left after the credit note, knocked off — paid')

// The bank rule still holds for everything else.
await refuses(`insert into payment_vouchers (voucher_no, voucher_type, direction, status, amount, payee_name, description, payment_date,
  approved_by, approved_at, executed_by, executed_at, created_by) values ('X1', 'receive_payment', 'credit', 'paid', 10, 'X', 'x', '2026-12-22', $1, now(), $1, now(), $1)`,
  [FINANCE], /voucher_requires_bank/, 'a paid receipt with no bank is still refused unless netting or a knock-off')

// An advance keeps its knock-offs.
await refuses(`update payment_vouchers set status = 'voided' where id = $1`, [adv], /has RM 5,000\.00 knocked off invoices — void those knock-offs first/, 'an advance with knock-offs is not voided')
await refuses(`update payment_vouchers set amount = 4000 where id = $1`, [adv], /cannot be less/, '…nor cut below them')
await refuses(`update payment_vouchers set reference_type = null where id = $1`, [adv], /stays an advance/, '…and stays an advance')
await q(`update payment_vouchers set status = 'voided' where id = $1`, [off1])
check(Number((await q(`select customer_advance_left($1) l`, [adv]))[0].l), 3000, 'voiding a knock-off gives its amount back to the advance')
await q(`update payment_vouchers set status = 'voided' where reference_type = 'advance_knock_off' and reference_id = $1`, [adv])
await q(`update payment_vouchers set status = 'voided' where id = $1`, [adv])
check((await q(`select status::text s from payment_vouchers where id = $1`, [adv]))[0].s, 'voided', 'with its knock-offs voided, the advance may be')
check((await q(`select customer_advance_left($1) l`, [adv]))[0].l, null, 'a voided advance has nothing left')
await q(`update payment_vouchers set amount = 950 where id = $1`, [plain])
check(Number((await q(`select amount from payment_vouchers where id = $1`, [plain]))[0].amount), 950, 'an ordinary receipt is untouched by the guard')

// ── Pools (the user: "它的receipt会记录去哪里一个什么pool 吗？因为我开单的时候可能还不一样的pool" → "可以，帮我加") ──
const poolRows = async no => [
  ...(await q(`select 'venture_pool' p, transaction_type::text t, amount::numeric a, description d from venture_pool where description like $1 order by created_at, t`, [`% ${no}:%`])),
  ...(await q(`select 'dept_pool_' || coalesce(dp.segment_key, lower(replace(dp.name, ' ', '_'))) p, x.transaction_type::text t, x.amount::numeric a, x.description d
                 from dept_pools x join departments dp on dp.id = x.department_id where x.description like $1 order by x.created_at, t`, [`% ${no}:%`])),
].map(r => [r.p, r.t, Number(r.a)])
const noOf = async id => (await q(`select voucher_no from payment_vouchers where id = $1`, [id]))[0].voucher_no

// Hookka's 4,000 came into Venture Pool; HR's invoice of 2,500 takes it — Venture Pool gives 2,500 to HR.
const vAdv = await receipt({ no: 'HV-OR-TEST-0101', amount: 4000, pool: 'venture_pool' })
const hrInv = await invoice({ no: 'HV-INV-202612-0201', total: 2500 })
const [{ id: koHr }] = await knock(hrInv, vAdv, 2500, '2026-12-22', JSON.stringify([{ pool: 'dept_pool_hr', amount: 2500 }]))
const koHrNo = await noOf(koHr)
check(await poolRows(koHrNo), [['venture_pool', 'expense_out', 2500], ['dept_pool_hr', 'np_in', 2500]],
  'the knock-off moves its amount from the pool the advance came into to the invoice’s pool')
check((await q(`select description d from dept_pools where description like $1`, [`PV ${koHrNo}:%`]))[0].d,
  `PV ${koHrNo}: Knock off advance HV-OR-TEST-0101 against HV-INV-202612-0201 — from venture_pool`, 'written as a receipt’s pool rows are — PV <no>: …')

// The invoice's pool is the advance's own: nothing moves.
const vInv = await invoice({ no: 'HV-INV-202612-0202', total: 500 })
const [{ id: koSame }] = await knock(vInv, vAdv, 500)
check(await poolRows(await noOf(koSame)), [], 'the same pool on both sides moves nothing')

// An advance into HR's pool, a Finance + Marketing invoice: HR gives each its share (inter_billing_out, no approval asked).
const hrAdv = await receipt({ no: 'HV-OR-TEST-0102', amount: 3000, pool: 'dept_pool_hr' })
const splitInv = await invoice({ no: 'HV-INV-202612-0203', total: 3000 })
const [{ id: koSplit }] = await knock(splitInv, hrAdv, 3000, '2026-12-22',
  JSON.stringify([{ pool: 'dept_pool_finance', amount: 1800 }, { pool: 'dept_pool_marketing', amount: 1200 }]))
check(await poolRows(await noOf(koSplit)), [['dept_pool_hr', 'inter_billing_out', 1800], ['dept_pool_hr', 'inter_billing_out', 1200],
  ['dept_pool_finance', 'np_in', 1800], ['dept_pool_marketing', 'np_in', 1200]], 'split across the invoice’s departments, each its share')

// A pool found by its department's name (Venture Office has no segment key).
const voAdv = await receipt({ no: 'HV-OR-TEST-0103', amount: 100, pool: 'venture_pool' })
const voInv = await invoice({ no: 'HV-INV-202612-0204', total: 100 })
const [{ id: koVo }] = await knock(voInv, voAdv, 100, '2026-12-22', JSON.stringify([{ pool: 'dept_pool_venture_office', amount: 100 }]))
check(await poolRows(await noOf(koVo)), [['venture_pool', 'expense_out', 100], ['dept_pool_venture_office', 'np_in', 100]], 'a pool found by its department’s name')

// What the pools say must add up, and be pools.
const badInv = await invoice({ no: 'HV-INV-202612-0205', total: 1000 })
const left0 = Number((await q(`select customer_advance_left($1) l`, [vAdv]))[0].l)
await refuses(`select knock_off_advance($1, $2, 600, '2026-12-22', '[{"pool":"dept_pool_hr","amount":500}]')`, [badInv, vAdv], /pools add up to RM 500\.00, not the RM 600\.00/, 'pools that do not add up are refused')
await refuses(`select knock_off_advance($1, $2, 600, '2026-12-22', '[{"pool":"invoice_payout_pool","amount":600}]')`, [badInv, vAdv], /not one an advance can go to/, 'not a pool an advance can go to')
await refuses(`select knock_off_advance($1, $2, 600, '2026-12-22', '[]')`, [badInv, vAdv], /Say which pool/, 'a pool is needed')
await refuses(`select knock_off_advance($1, $2, 600, '2026-12-22', '[{"pool":"dept_pool_nobody","amount":600}]')`, [badInv, vAdv], /No department has the pool dept_pool_nobody/, 'an unknown department’s pool is refused…')
check([Number((await q(`select customer_advance_left($1) l`, [vAdv]))[0].l), await status(badInv)], [left0, 'issued'], '…and nothing of it is left behind')

// Void on the knock-off (voidPaidReceipt → reverse_voucher_pool_rows) moves the money back.
await q(`update payment_vouchers set status = 'voided' where id = $1`, [koSplit])
check(Number(await q(`select reverse_voucher_pool_rows($1) n`, [await noOf(koSplit)]).then(r => r[0].n)), 4, 'Void reverses each pool row the knock-off wrote')
const net = async (pool) => Number((await q(`select coalesce(sum(case when x.transaction_type::text in ('np_in','void_in') then x.amount else -x.amount end), 0) n
  from dept_pools x join departments d on d.id = x.department_id where d.segment_key = $1 and x.description like $2`, [pool, `%${await noOf(koSplit)}:%`]))[0].n)
check([await net('hr'), await net('finance'), await net('marketing')], [0, 0, 0], '…so every pool is back where it was')
check(Number((await q(`select customer_advance_left($1) l`, [hrAdv]))[0].l), 3000, '…and the advance has its 3,000 back')

// ── 20261223110000: Venture (Office)'s cash comes down with the pool (2026-12-23 — the user, on the Daily Bank: its
// Balance B/F read 2,587.46 over the GL). The Daily Bank and the Dept Pool page read Venture's cash as the GL plus the
// internal Venture Office department's rows, so a department's rows and Venture Office's must net to nothing: a
// knock-off moves no bank. ──
await q(`alter table departments add column is_internal boolean not null default false`)
await q(`update departments set is_internal = true where name = 'Venture Office'`)
const cash = async no => Number((await q(`select coalesce(sum(case when transaction_type::text in ('np_in', 'void_in') then amount else -amount end), 0) n
  from dept_pools where description like $1`, [`% ${no}:%`]))[0].n)
const jsonPools = (...parts) => JSON.stringify(parts.map(([pool, amount]) => ({ pool, amount })))
const bAdv = await receipt({ no: 'HV-OR-TEST-0201', amount: 5000, pool: 'venture_pool' })
const knockNew = async (no, amount, pools, from = bAdv) => (await knock(await invoice({ no, total: amount }), from, amount, '2026-12-22', pools))[0].id
const old1 = await knockNew('HV-INV-202612-0301', 320.9, jsonPools(['dept_pool_hr', 320.9]))
const old2 = await knockNew('HV-INV-202612-0302', 1000, jsonPools(['dept_pool_hr', 600], ['dept_pool_marketing', 400]))
const oldVoid = await knockNew('HV-INV-202612-0303', 50, jsonPools(['dept_pool_hr', 50]))
await q(`update payment_vouchers set status = 'voided' where id = $1`, [oldVoid])
await q(`select reverse_voucher_pool_rows($1)`, [await noOf(oldVoid)])
const [no1, no2, noVoid, noVo, noSplit] = await Promise.all([old1, old2, oldVoid, koVo, koSplit].map(noOf))
check([await cash(no1), await cash(no2)], [320.9, 1000], 'before: the department went up and Venture (Office) did not come down')

const fix = await readFile(new URL('../../supabase/migrations/20261223110000_advance_knock_off_venture_cash.sql', import.meta.url), 'utf8')
await db.exec(fix)
check([await cash(no1), await cash(no2)], [0, 0], 'the knock-offs standing get the offset they missed — one row a department')
check([await cash(noVoid), await cash(noVo), await cash(noSplit)], [0, 0, 0], 'one voided before stays at nothing; Venture Pool to Venture Office moves no cash')
const count = async () => Number((await q(`select count(*) n from dept_pools`))[0].n)
const before = await count()
await db.exec(fix)
check(await count(), before, 'run again, it adds nothing')

const fresh = await knockNew('HV-INV-202612-0304', 700, jsonPools(['dept_pool_finance', 700]))
check(await poolRows(await noOf(fresh)), [['venture_pool', 'expense_out', 700], ['dept_pool_venture_office', 'inter_billing_out', 700], ['dept_pool_finance', 'np_in', 700]],
  'a new knock-off: Venture Pool and Venture (Office) both give, Finance gets')
check(await cash(await noOf(fresh)), 0, '…no cash made')
await q(`update payment_vouchers set status = 'voided' where id = $1`, [fresh])
check(Number((await q(`select reverse_voucher_pool_rows($1) n`, [await noOf(fresh)]))[0].n), 3, 'Void takes all three back')
const voNet = async no => Number((await q(`select coalesce(sum(case when x.transaction_type::text in ('np_in', 'void_in') then x.amount else -x.amount end), 0) n
  from dept_pools x join departments d on d.id = x.department_id where d.is_internal and x.description like $1`, [`% ${no}:%`]))[0].n)
check(await voNet(await noOf(fresh)), 0, '…Venture (Office)’s too')

// The other way: a department's advance paying Venture's invoice brings Venture (Office) up.
const finAdv = await receipt({ no: 'HV-OR-TEST-0202', amount: 900, pool: 'dept_pool_finance' })
const back = await knockNew('HV-INV-202612-0305', 900, jsonPools(['venture_pool', 900]), finAdv)
check([await voNet(await noOf(back)), await cash(await noOf(back))], [900, 0], 'Finance to Venture: Venture (Office) gets what Finance gives')

console.log(`validate-customer-advance: ${checks} checks passed`)
