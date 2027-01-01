// Local PostgreSQL regression for 20270103060000 — how many requests wait for Finance is counted, not read (2027-01-02, PR 6 of
// the database's lightening). The migration runs VERBATIM, twice, over the columns it names, production's row policies on the
// payrolls' requests and on vouchers in short (the treasury's, or none), and stand-ins for the two functions whose lists it
// counts. Under test: what counts is what the page's "Waiting for you" holds (requests-model.ts › waitingForFinance): a payroll
// not funded to the sen, a voided voucher no funding, a claim and a request with no voucher yet; payroll only when asked for;
// nobody counts what they may not read. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE payment_voucher_status AS ENUM ('draft', 'pending_approval', 'approved', 'paid', 'voided');
    CREATE FUNCTION treasury() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.treasury', true), '') = 'yes' $$;
    CREATE TABLE payroll_payment_requests(id uuid PRIMARY KEY, amount numeric(15,2) NOT NULL, status text NOT NULL);
    CREATE TABLE payment_vouchers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), amount numeric(15,2) NOT NULL, status payment_voucher_status NOT NULL, reference_type text, reference_id uuid);
    CREATE TABLE lists(claims jsonb NOT NULL DEFAULT '[]', requests jsonb NOT NULL DEFAULT '[]');
    INSERT INTO lists DEFAULT VALUES;
    ALTER TABLE payroll_payment_requests ENABLE ROW LEVEL SECURITY; ALTER TABLE payment_vouchers ENABLE ROW LEVEL SECURITY;
    CREATE POLICY r ON payroll_payment_requests FOR SELECT TO authenticated USING ((SELECT treasury()));
    CREATE POLICY r ON payment_vouchers FOR SELECT TO authenticated USING ((SELECT treasury()));
    -- The two lists the page reads, their own question first.
    CREATE FUNCTION claim_payment_queue() RETURNS TABLE(claim_id uuid, voucher_id uuid) LANGUAGE sql STABLE SECURITY DEFINER AS
      $$ SELECT (c->>'id')::uuid, (c->>'voucher')::uuid FROM lists, jsonb_array_elements(claims) c WHERE (SELECT treasury()) $$;
    CREATE FUNCTION payment_requests_for_finance() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
    BEGIN
      IF NOT treasury() THEN RAISE EXCEPTION 'Payment requests are Finance''s.' USING ERRCODE = '42501'; END IF;
      RETURN (SELECT requests FROM lists);
    END $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    GRANT SELECT ON payroll_payment_requests, payment_vouchers TO authenticated;
  `)
  const migration = (await readFile(new URL('../../supabase/migrations/20270103060000_finance_requests_counted.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(migration)
  await db.exec(migration)
  checks++

  const as = async (treasury, f) => {
    await db.exec(`SET test.treasury = '${treasury ? 'yes' : ''}'; SET ROLE authenticated`)
    try { return await f() } finally { await db.exec('RESET ROLE; RESET test.treasury') }
  }
  const waiting = (payroll = true) => as(true, () => one('SELECT finance_requests_waiting($1)', [payroll]))
  const payroll = (n, amount, status = 'submitted') => q('INSERT INTO payroll_payment_requests VALUES ($1, $2, $3)', [id(n), amount, status])
  const voucher = (n, amount, status = 'pending_approval', type = 'payroll_payment_request') => one(
    'INSERT INTO payment_vouchers(amount, status, reference_type, reference_id) VALUES ($1, $2, $3, $4) RETURNING id', [amount, status, type, id(n)])

  check([await waiting(), await waiting(false)], [0, 0], 'nothing waits')

  // ── A payroll to fund ──
  await payroll(1, '1000.00')
  check([await waiting(), await waiting(false)], [1, 0], "HR's request waits, and only for whoever sees payroll")
  const first = await voucher(1, '400.00')
  check(await waiting(), 1, 'funded in part: it still waits')
  const second = await voucher(1, '599.99', 'paid')
  check(await waiting(), 1, 'a sen short: it still waits')
  await voucher(1, '0.01', 'draft')
  check(await waiting(), 0, 'funded to the sen, whatever stage its vouchers are at: it waits no more')
  await q(`UPDATE payment_vouchers SET status = 'voided' WHERE id = $1`, [second])
  check(await waiting(), 1, 'a voucher voided is no funding')
  await q(`UPDATE payment_vouchers SET amount = 1000.00 WHERE id = $1`, [first])
  check(await waiting(), 0, 'nor is more than it asked')
  await payroll(2, '50.00')
  await voucher(2, '50.00', 'pending_approval', 'payroll_statutory')
  check(await waiting(), 1, "another kind of voucher with its id is not its funding")
  await payroll(3, '70.00', 'pv_generated')
  await payroll(4, '70.00', 'completed')
  await payroll(5, '70.00', 'cancelled')
  check([await waiting(), await waiting(false)], [2, 0], 'open or with vouchers made; not one completed or cancelled')

  // ── A claim, a request of the staff's ──
  await q(`UPDATE lists SET claims = $1, requests = $2`, [
    JSON.stringify([{ id: id(21), voucher: null }, { id: id(22), voucher: id(90) }, { id: id(23), voucher: null }]),
    JSON.stringify([{ id: id(31), pvId: id(91) }, { id: id(32), pvId: null }, { id: id(33) }, { id: id(34), pvId: null }])])
  check([await waiting(), await waiting(false)], [2 + 2 + 3, 2 + 3], 'the ones with no voucher yet')

  // ── Who may ──
  await assert.rejects(() => as(false, () => one('SELECT finance_requests_waiting(true)')), /Payment requests are Finance's/, 'without the treasury it is refused, as the page')
  checks++
  const [fn] = await q(`SELECT provolatile, prosecdef FROM pg_proc WHERE oid = 'public.finance_requests_waiting(boolean)'::regprocedure`)
  check(fn, { provolatile: 's', prosecdef: false }, 'it writes nothing, and runs as whoever asks')
  check([await one(`SELECT has_function_privilege('anon', 'public.finance_requests_waiting(boolean)', 'EXECUTE')`), await one(`SELECT has_function_privilege('authenticated', 'public.finance_requests_waiting(boolean)', 'EXECUTE')`)], [false, true], 'not for the publishable key')

  console.log(`PASS: ${checks} checks of how many requests wait for Finance. The real migration 20270103060000 (twice); synthetic rows. No live database connection.`)
} finally {
  await db.close()
}
