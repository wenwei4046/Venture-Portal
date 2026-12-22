// Local PostgreSQL regression for 20261222010000 (2026-12-22, a repaid loan still takes the interest it owes — the
// user, on The Cont's 10,000: principal repaid by contra 13 Nov, RM 1,600.04 interest received later; "可以，帮我改").
// Production's guard (block_repayment_on_inactive_loan, md5-checked) runs first over stand-in tables, then the
// migration VERBATIM; repayments are inserted on loans in every status. No live I/O.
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

await db.exec(`
  create type public.loan_status as enum ('pending_approval', 'active', 'fully_repaid', 'cancelled');
  create type public.repayment_type as enum ('principal', 'interest', 'penalty', 'netting');
  create table public.loans (id text primary key, principal numeric(15,2) not null, status public.loan_status not null,
    interest_waived boolean not null default false);
  create table public.repayments (id serial primary key, loan_id text not null references public.loans(id),
    amount numeric(15,2) not null, payment_type public.repayment_type not null, payment_date date not null);
  -- production's body, as read 2026-12-22
  CREATE OR REPLACE FUNCTION public.block_repayment_on_inactive_loan() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_status loan_status;
BEGIN
    SELECT status INTO v_status FROM loans WHERE id = NEW.loan_id;

    IF v_status NOT IN ('active') THEN
        RAISE EXCEPTION 'Cannot record repayment on loan with status %. Loan must be active.', v_status
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;
  create trigger trg_block_repayment_inactive before insert on public.repayments
    for each row execute function public.block_repayment_on_inactive_loan();
`)
check((await q(`select md5(prosrc) m from pg_proc where proname = 'block_repayment_on_inactive_loan'`))[0].m,
  '8baae3dcb2547d138a4e92ea4dc210a8', "production's guard, as it was read")

await q(`insert into loans values ('active', 60000, 'active', false), ('repaid', 10000, 'fully_repaid', false), ('waived', 5000, 'fully_repaid', true),
  ('pending', 1000, 'pending_approval', false), ('cancelled', 1000, 'cancelled', false)`)
const pay = (loan, type, amount = 100) =>
  q(`insert into repayments (loan_id, amount, payment_type, payment_date) values ($1, $2, $3, '2026-12-22') returning id`, [loan, amount, type])

// ── Before: a repaid loan's interest has nowhere to go ──
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('repaid', 1600.04, 'interest', '2026-12-22')`, [],
  /Loan must be active/, "before: production refuses the interest on The Cont's repaid 10,000")

// ── The migration, verbatim ──
await db.exec(await readFile(new URL('../../supabase/migrations/20261222010000_repaid_loan_takes_interest.sql', import.meta.url), 'utf8'))

for (const type of ['principal', 'interest', 'penalty']) {
  check((await pay('active', type)).length, 1, `an active loan still takes ${type}`)
}
check((await pay('repaid', 'interest', 1600.04)).length, 1, 'a fully repaid loan takes the interest it owes')
check((await pay('repaid', 'penalty', 50)).length, 1, '…and a penalty')
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('repaid', 100, 'principal', '2026-12-22')`, [],
  /fully repaid — only the interest or penalty/, 'a fully repaid loan refuses principal')
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('repaid', 100, 'netting', '2026-12-22')`, [],
  /fully repaid — only the interest or penalty/, '…and netting')
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('waived', 100, 'interest', '2026-12-22')`, [],
  /was waived/, 'a repaid loan whose leftover interest was waived refuses interest')
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('pending', 100, 'interest', '2026-12-22')`, [],
  /status pending_approval\. Loan must be active/, 'a pending loan refuses, as before')
await refuses(`insert into repayments (loan_id, amount, payment_type, payment_date) values ('cancelled', 100, 'interest', '2026-12-22')`, [],
  /status cancelled\. Loan must be active/, 'a cancelled loan refuses, as before')
check((await q(`select status::text s from loans where id = 'repaid'`))[0].s, 'fully_repaid', 'the repaid loan stays repaid')
check((await q(`select count(*)::int n from repayments`))[0].n, 5, 'only the allowed repayments were written')

console.log(`validate-repaid-loan-interest: ${checks} checks passed`)
