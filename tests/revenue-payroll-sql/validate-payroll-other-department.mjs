// Local PostgreSQL regression for 20261203120000_payroll_pays_every_provisioned_department (2026-12-03): November's
// Submit to Finance · 29 was refused — "… (Lead Department) is in a department that has no payroll bucket" — because
// payroll_bucket knew five departments by name. A provisioned department that is none of them is bucket `other` now,
// and its CTC is in the batch's (and the month's run's) total_amount, which is what the funding request asks for.
//
// The migration's own sections run VERBATIM — payroll_bucket, the bucket CHECK, the totals' columns and expressions,
// and the statement swaps (pg_temp.swap_check) — over stand-ins of payroll_batch_lines / payroll_batches /
// payroll_runs and of payroll_submit_batch / payroll_send_back_batch holding exactly the statements production's
// bodies hold where the swaps land. Its section 0 (production's md5s) is production's alone and is not run here; the
// dry-run on production (in a transaction rolled back, 2026-12-03) submitted the real November row: batch #2
// other_total = total_amount = the request = RM 4,252.15, the pool dept_pool_lead_department, the accrual's segment
// lead_department, the run 125,077.31 + 4,252.15. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migrations = new URL('../../supabase/migrations/', import.meta.url)
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const lf = text => text.replace(/\r\n/g, '\n')

let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}

const file = lf(await readFile(new URL('20261203120000_payroll_pays_every_provisioned_department.sql', migrations), 'utf8'))
const section = (from, to) => {
  const a = file.indexOf(from)
  const b = file.indexOf(to, a)
  assert(a >= 0 && b > a, `Missing section ${from}`)
  return file.slice(a, b)
}

// ── Before: production's tables as they stand ─────────────────────────────
await db.exec(`
  CREATE TABLE payroll_runs (
    id INT PRIMARY KEY, period_month DATE NOT NULL,
    marketing_opex_total DECIMAL(15,2) NOT NULL DEFAULT 0, hr_opex_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    finance_opex_total DECIMAL(15,2) NOT NULL DEFAULT 0, director_salary_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    director_office_total DECIMAL(15,2) NOT NULL DEFAULT 0, it_opex_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    revenue_opex_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC GENERATED ALWAYS AS (marketing_opex_total + hr_opex_total + finance_opex_total
      + director_salary_total + director_office_total + it_opex_total + revenue_opex_total) STORED);
  CREATE TABLE payroll_batches (
    id SERIAL PRIMARY KEY, run_id INT NOT NULL, period_month DATE NOT NULL, status TEXT NOT NULL DEFAULT 'submitted',
    marketing_total DECIMAL(15,2) NOT NULL DEFAULT 0, hr_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    finance_total DECIMAL(15,2) NOT NULL DEFAULT 0, director_office_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    it_total DECIMAL(15,2) NOT NULL DEFAULT 0, revenue_total DECIMAL(15,2) NOT NULL DEFAULT 0,
    director_total DECIMAL(15,2) NOT NULL DEFAULT 0, departments JSONB, submitted_by_name TEXT,
    total_amount DECIMAL(15,2) GENERATED ALWAYS AS (marketing_total + hr_total + finance_total
      + director_office_total + it_total + revenue_total + director_total) STORED);
  CREATE TABLE payroll_batch_lines (
    id SERIAL PRIMARY KEY, batch_id INT, ctc DECIMAL(15,2) NOT NULL,
    bucket TEXT NOT NULL CONSTRAINT payroll_batch_lines_bucket_check CHECK (bucket IN
      ('marketing', 'hr', 'finance', 'director_office', 'it', 'revenue', 'director')));
  CREATE TABLE waiting (bucket TEXT, ctc DECIMAL(15,2));

  CREATE FUNCTION payroll_bucket(p_segment_key text, p_payroll_source text, p_row_source text)
   RETURNS text LANGUAGE sql IMMUTABLE AS $function$
    SELECT CASE
        WHEN p_segment_key = 'marketing'       THEN 'marketing'
        WHEN p_segment_key = 'hr'              THEN 'hr'
        WHEN p_segment_key = 'finance'         THEN 'finance'
        WHEN p_segment_key = 'director_office' THEN 'director_office'
        WHEN p_segment_key = 'it'              THEN 'it'
        WHEN p_payroll_source = 'commission' OR p_row_source = 'commission' THEN 'revenue'
        ELSE NULL
    END;
  $function$;

  -- The statements production's payroll_submit_batch / payroll_send_back_batch hold where the swaps land.
  CREATE FUNCTION payroll_submit_batch(p_period date, p_expected_people integer, p_expected_total numeric)
   RETURNS integer LANGUAGE plpgsql SECURITY DEFINER AS $function$
  DECLARE v_batch_id INT; v_run payroll_runs%ROWTYPE;
  BEGIN
    SELECT * INTO v_run FROM payroll_runs WHERE period_month = p_period;
    INSERT INTO payroll_batches (run_id, period_month,
        marketing_total, hr_total, finance_total, director_office_total, it_total, revenue_total, director_total,
        departments, submitted_by_name)
    SELECT v_run.id, p_period,
           coalesce(sum(ctc) FILTER (WHERE bucket = 'marketing'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'hr'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'finance'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'director_office'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'it'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'revenue'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'director'), 0),
           '[]'::JSONB, 'HR'
      FROM waiting
    RETURNING id INTO v_batch_id;
    INSERT INTO payroll_batch_lines (batch_id, ctc, bucket) SELECT v_batch_id, ctc, bucket FROM waiting;

    UPDATE payroll_runs r
       SET marketing_opex_total  = r.marketing_opex_total  + b.marketing_total,
           hr_opex_total         = r.hr_opex_total         + b.hr_total,
           finance_opex_total    = r.finance_opex_total    + b.finance_total,
           director_office_total = r.director_office_total + b.director_office_total,
           it_opex_total         = r.it_opex_total         + b.it_total,
           revenue_opex_total    = r.revenue_opex_total    + b.revenue_total,
           director_salary_total = r.director_salary_total + b.director_total
      FROM payroll_batches b
     WHERE b.id = v_batch_id AND r.id = v_run.id;
    RETURN v_batch_id;
  END;
  $function$;

  CREATE FUNCTION payroll_send_back_batch(p_batch_id uuid, p_reason text DEFAULT NULL)
   RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $function$
  BEGIN
    RAISE EXCEPTION 'the integer stand-in below is the one called';
  END;
  $function$;
`)

// An old batch, before the migration.
await q(`INSERT INTO payroll_runs (id, period_month) VALUES (1, '2026-10-01'), (2, '2026-11-01')`)
await q(`INSERT INTO waiting VALUES ('hr', 1000), ('it', 250.50)`)
const oldBatch = await one(`SELECT payroll_submit_batch('2026-10-01', 2, 1250.50)`)
check(await one(`SELECT total_amount::text FROM payroll_batches WHERE id = $1`, [oldBatch]), '1250.50', 'old batch before')

// Before: Lead Department has no bucket (the refusal HR saw).
check(await one(`SELECT payroll_bucket('lead_department', 'imported', 'imported')`), null, 'before: no bucket')

// ── The migration's sections 1–3 (the bucket, the CHECK, the totals) ──────
await db.exec(section('-- ── 1. Any provisioned department has a bucket', '-- ── 4. Submit fills it'))

// The send-back swap lands in a function of its own; PGlite's stand-in takes an integer batch id.
await db.exec(`
  DROP FUNCTION payroll_send_back_batch(uuid, text);
  CREATE FUNCTION payroll_send_back_batch(p_batch_id uuid, p_reason text DEFAULT NULL)
   RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $function$
  DECLARE v_batch payroll_batches%ROWTYPE;
  BEGIN
    SELECT * INTO v_batch FROM payroll_batches WHERE id = ('x' || substr(p_batch_id::text, 25, 12))::bit(48)::bigint;
    UPDATE payroll_batches SET status = 'sent_back' WHERE id = v_batch.id;
    UPDATE payroll_runs r
       SET marketing_opex_total  = r.marketing_opex_total  - v_batch.marketing_total,
           hr_opex_total         = r.hr_opex_total         - v_batch.hr_total,
           finance_opex_total    = r.finance_opex_total    - v_batch.finance_total,
           director_office_total = r.director_office_total - v_batch.director_office_total,
           it_opex_total         = r.it_opex_total         - v_batch.it_total,
           revenue_opex_total    = r.revenue_opex_total    - v_batch.revenue_total,
           director_salary_total = r.director_salary_total - v_batch.director_total
     WHERE r.id = v_batch.run_id;
  END;
  $function$;
`)

// ── Section 4 (the swaps) and the migration's own "what landed" checks — twice: a second run changes nothing ─
const swaps = section('-- ── 4. Submit fills it', 'COMMIT;')
await db.exec(swaps)
const submitOnce = await one(`SELECT prosrc FROM pg_proc WHERE proname = 'payroll_submit_batch'`)
await db.exec(swaps)
check(await one(`SELECT prosrc FROM pg_proc WHERE proname = 'payroll_submit_batch'`), submitOnce, 'a second run changes nothing')

// ── The bucket ────────────────────────────────────────────────────────────
for (const [seg, src, row, want] of [
  ['lead_department', 'imported', 'imported', 'other'],
  ['hr', 'imported', 'imported', 'hr'],
  ['it', 'imported', 'imported', 'it'],
  ['marketing', 'imported', 'imported', 'marketing'],
  ['revenue_department', 'commission', 'commission', 'revenue'],
  ['lead_department', 'imported', 'commission', 'revenue'],
  ['director', 'imported', 'imported', null],
  ['corporate', 'imported', 'imported', null],
  [null, 'imported', 'imported', null],
]) {
  check(await one(`SELECT payroll_bucket($1, $2, $3)`, [seg, src, row]), want, `bucket of ${seg} / ${row}`)
}

// ── A batch with Lead Department's person: its CTC is in the total Finance is asked for ──
check(await one(`SELECT total_amount::text FROM payroll_batches WHERE id = $1`, [oldBatch]), '1250.50', 'old batch unchanged')
check(await one(`SELECT other_total::text FROM payroll_batches WHERE id = $1`, [oldBatch]), '0.00', 'old batch other 0')
check(await one(`SELECT total_amount::text FROM payroll_runs WHERE id = 1`), '1250.50', 'old run unchanged')

await q(`DELETE FROM waiting`)
await q(`INSERT INTO waiting VALUES ('hr', 1000), ($1, 4252.15)`, [await one(`SELECT payroll_bucket('lead_department', 'imported', 'imported')`)])
const nov = await one(`SELECT payroll_submit_batch('2026-11-01', 2, 5252.15)`)
check(await q(`SELECT hr_total::text AS hr, other_total::text AS other, total_amount::text AS total FROM payroll_batches WHERE id = $1`, [nov]),
  [{ hr: '1000.00', other: '4252.15', total: '5252.15' }], 'the batch counts the other department')
check(await q(`SELECT bucket, ctc::text FROM payroll_batch_lines WHERE batch_id = $1 ORDER BY bucket`, [nov]),
  [{ bucket: 'hr', ctc: '1000.00' }, { bucket: 'other', ctc: '4252.15' }], 'its lines take `other`')
check(await q(`SELECT hr_opex_total::text AS hr, other_opex_total::text AS other, total_amount::text AS total FROM payroll_runs WHERE id = 2`),
  [{ hr: '1000.00', other: '4252.15', total: '5252.15' }], 'the run counts it')

// A bucket nobody named is still refused.
await assert.rejects(() => q(`INSERT INTO payroll_batch_lines (batch_id, ctc, bucket) VALUES ($1, 1, 'lead_department')`, [nov]),
  /payroll_batch_lines_bucket_check/, 'an unknown bucket is refused')
checks++

// ── Sent back: the run gives it back ─────────────────────────────────────
await q(`SELECT payroll_send_back_batch(('00000000-0000-4000-8000-' || lpad(to_hex($1::int), 12, '0'))::uuid)`, [nov])
check(await q(`SELECT other_opex_total::text AS other, total_amount::text AS total FROM payroll_runs WHERE id = 2`),
  [{ other: '0.00', total: '0.00' }], 'a send-back takes it off the run')

console.log(`payroll pays every provisioned department: ${checks} checks passed`)
