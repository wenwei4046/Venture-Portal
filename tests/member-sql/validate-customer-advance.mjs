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
  create table public.credit_notes (id uuid primary key default gen_random_uuid(), invoice_id uuid, amount numeric(15,2), status text);
  create table public.payment_vouchers (id uuid primary key default gen_random_uuid(), voucher_no varchar unique,
    voucher_type public.payment_voucher_type not null, status public.payment_voucher_status not null default 'draft',
    amount numeric not null, payee_name text not null, payee_company_id uuid, bank_account_id uuid, reference_type text,
    reference_id uuid, description text not null, notes text, payment_method text not null default 'bank_transfer',
    payment_date date, approved_by uuid, approved_at timestamptz, executed_by uuid, executed_at timestamptz,
    created_by uuid not null, direction text not null default 'debit', invoice_id uuid,
    constraint amount_positive check (amount > 0),
    constraint voucher_requires_bank check (status <> all (array['paid'::payment_voucher_status, 'pending_approval'::payment_voucher_status])
      or coalesce(payment_method, '') = 'netting' or bank_account_id is not null));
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
check((await q(`select md5(prosrc) m from pg_proc where proname = 'mark_invoice_paid_on_voucher_insert'`))[0].m,
  '1827dc73728eedfb603ccc29ea0aee0e', "production's mark_invoice_paid_on_voucher_insert, as it was read")

// An advance: Hookka paid 5,000 into Hong Leong on 1 Dec, ahead of its invoices (Create receipt · Advance).
const receipt = async ({ no, amount, payer = 'Hookka', company = HOOKKA, date = '2026-12-01', ref = 'customer_advance' }) =>
  (await q(`insert into payment_vouchers (voucher_no, voucher_type, direction, status, amount, payee_name, payee_company_id, bank_account_id,
     reference_type, description, payment_date, approved_by, approved_at, executed_by, executed_at, created_by)
     values ($1, 'receive_payment', 'credit', 'paid', $2, $3, $4, $5, $6, 'Advance', $7, $8, now(), $8, now(), $8) returning id`,
    [no, amount, payer, company, HL, ref, date, FINANCE]))[0].id
const invoice = async ({ no, total, type = 'subsidiary', company = HOOKKA, name = null }) =>
  (await q(`insert into invoices (invoice_no, company_id, billable_to_type, billable_to_freetext_name, total_amount) values ($1, $2, $3, $4, $5) returning id`,
    [no, type === 'subsidiary' ? company : null, type, name, total]))[0].id
const status = async id => (await q(`select status::text s from invoices where id = $1`, [id]))[0].s
const knock = (inv, adv, amount, date = '2026-12-22') => q(`select knock_off_advance($1, $2, $3, $4::date) as id`, [inv, adv, amount, date])

const adv = await receipt({ no: 'HV-OR-TEST-0001', amount: 5000 })
const taken = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).slice(0, 7).replace('-', '')
await receipt({ no: `HV-OR-${taken}-0002`, amount: 1, payer: 'Someone', company: null, ref: null })   // count + 1 already taken
const small = await invoice({ no: 'HV-INV-202612-0101', total: 3000 })
const big = await invoice({ no: 'HV-INV-202612-0102', total: 8000 })

// ── Before: no knock-off, and a paid receipt with no bank is refused unless netting ──
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [small, adv], /function knock_off_advance.*does not exist/, 'before: there is no knock-off')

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
await refuses(`select knock_off_advance($1, $2, 2500, '2026-12-22')`, [big, adv], /has RM 2,000\.00 left/, 'no more than the advance has left')
await knock(big, adv, 2000)
check(await status(big), 'issued', 'a part knock-off leaves the invoice issued')
check(Number((await q(`select customer_advance_left($1) l`, [adv]))[0].l), 0, '…and the advance used up')
await refuses(`select knock_off_advance($1, $2, 1, '2026-12-22')`, [big, adv], /has RM 0\.00 left/, 'a used-up advance takes nothing more')

// A second advance pays the rest — never more than the invoice still owes.
const adv2 = await receipt({ no: 'HV-OR-TEST-0002', amount: 10000, date: '2026-12-10' })
await refuses(`select knock_off_advance($1, $2, 6000.01, '2026-12-22')`, [big, adv2], /HV-INV-202612-0102 still owes RM 6,000\.00/, 'no more than the invoice still owes')
await knock(big, adv2, 6000)
check(await status(big), 'paid', 'the rest knocked off — paid')
await refuses(`select knock_off_advance($1, $2, 1, '2026-12-22')`, [big, adv2], /Only an issued invoice still owed/, 'a paid invoice takes no knock-off')

// Only the same customer's advance, and only on an invoice billed to a customer.
const carres = await invoice({ no: 'HV-INV-202612-0103', total: 1000, company: CARRES })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [carres, adv2], /came from Hookka, not the customer billed on HV-INV-202612-0103/, "another company's invoice refuses")
const dept = await invoice({ no: 'HV-INV-202612-0104', total: 1000, type: 'dept_pool' })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [dept, adv2], /not the customer billed/, 'a department invoice refuses')
const walkIn = await receipt({ no: 'HV-OR-TEST-0003', amount: 800, payer: 'Tan Ah Kow', company: null })
const byName = await invoice({ no: 'HV-INV-202612-0105', total: 500, type: 'freetext', name: '  tan ah kow ' })
await knock(byName, walkIn, 500)
check(await status(byName), 'paid', 'billed by name: the same name (any case, spaces trimmed) knocks off')
const other = await invoice({ no: 'HV-INV-202612-0106', total: 500, type: 'freetext', name: 'Lim' })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [other, walkIn], /not the customer billed/, '…another name does not')

// Not an advance, dates, amounts.
const plain = await receipt({ no: 'HV-OR-TEST-0004', amount: 900, ref: null })
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [carres, plain], /not an advance received/, 'an ordinary receipt is no advance')
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-09')`, [carres, await receipt({ no: 'HV-OR-TEST-0005', amount: 300, payer: 'Carres', company: CARRES, date: '2026-12-10' })],
  /cannot be dated before the advance came in \(10 Dec 2026\)/, 'not dated before the advance')
const carresAdv = (await q(`select id from payment_vouchers where voucher_no = 'HV-OR-TEST-0005'`))[0].id
await refuses(`select knock_off_advance($1, $2, 100, (now() + interval '3 days')::date)`, [carres, carresAdv], /cannot be in the future/, 'not in the future')
await refuses(`select knock_off_advance($1, $2, 0, '2026-12-22')`, [carres, carresAdv], /Enter the amount/, 'an amount is needed')
await q(`insert into period_locks values ('2026-12-01')`)
await refuses(`select knock_off_advance($1, $2, 100, '2026-12-22')`, [carres, carresAdv], /period of Dec 2026 is locked/, 'not in a locked month')
await q(`delete from period_locks`)

// A credit note counts against what is still owed.
await q(`insert into credit_notes (invoice_id, amount, status) values ($1, 900, 'approved')`, [carres])
await refuses(`select knock_off_advance($1, $2, 200, '2026-12-22')`, [carres, carresAdv], /still owes RM 100\.00/, 'a credit note leaves less owed')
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

console.log(`validate-customer-advance: ${checks} checks passed`)
