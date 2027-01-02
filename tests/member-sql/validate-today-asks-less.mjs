// Local PostgreSQL regression for 20270103200000 (opening the Revenue app asks less, 2027-01-02). The migration runs VERBATIM over the
// tables and readers it asks, which are stood in for by what is asked of them alone. Under test:
//   member_income_facts(): every part is what the question it stands for answered, for that person and month and nobody else's; which
//     months are handed over as kept (this sub-department's unless the close stands for it, and every other one they sit or direct in
//     and were not closed in); one that cannot be told takes nothing else with it; the service role's alone;
//   member_opening(): each part is its reader's own answer, one that refuses closes itself alone and the snapshot's refusal keeps its
//     words; a signed-in person's alone; both change nothing (READ ONLY).
// The same figures on production's own rows, every person and month: looked at the night it went live. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const sql = (await readFile(new URL('../../supabase/migrations/20270103200000_today_asks_less.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const as = async (role, text, params = []) => {
  await db.exec(`BEGIN READ ONLY; SET LOCAL ROLE ${role}`)
  try { return Object.values((await db.query(text, params)).rows[0])[0] } finally { await db.exec('ROLLBACK') }
}
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [FAIR, IR, DC, ME, YOU] = [1, 2, 3, 11, 12].map(id)

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;
    CREATE TABLE comm_sub_departments (id uuid PRIMARY KEY, name text NOT NULL);
    CREATE TABLE comm_cutovers (sub_department_id uuid PRIMARY KEY, first_paid_month date NOT NULL);
    CREATE TABLE comm_schemes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid, is_active boolean, effective_to date,
      enable_kpi boolean DEFAULT true, enable_margin_incentive boolean DEFAULT false, margin_penalty_from date, enable_override boolean DEFAULT true, enable_group_incentive boolean DEFAULT false);
    CREATE TABLE comm_hierarchy (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid, staff_id uuid, effective_from date, effective_to date);
    CREATE TABLE comm_director_pay (scheme_id uuid, staff_id uuid);
    CREATE TABLE comm_salesperson_closes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid, period_month date, staff_id uuid, total_commission numeric, summary jsonb DEFAULT '{"a": 1}',
      statement jsonb, deferred_orders jsonb DEFAULT '[]', payout_parts jsonb DEFAULT '[]', closed_at timestamptz DEFAULT '2027-01-05T03:04:05.678Z', reopened_at timestamptz);
    CREATE TABLE hr_staff_costs (id uuid PRIMARY KEY, basic_salary numeric, hire_date date, resignation_date date, epf_category text, socso_category text, pcb_category text, children_count integer,
      is_epf_exempt boolean, tax_mode text, withholding_rate numeric, nric text);
    CREATE TABLE hr_monthly_payroll (staff_id uuid, period_month date, status text, basic_salary numeric, commission_amount numeric, gross numeric, net numeric, statutory_allowance numeric, non_statutory_allowance numeric,
      ot_amount numeric, deduction_amount numeric, skbbk_amount numeric, prorata_days_worked numeric, prorata_days_in_month numeric, epf_er numeric, epf_ee numeric, socso_er numeric, socso_ee numeric, eis_er numeric, eis_ee numeric,
      pcb numeric, commission_adjustment_amount numeric, bank_account text);
    CREATE TABLE revenue_pay_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid, period_month date, kind text, description text, amount numeric, sort_order integer, created_at timestamptz DEFAULT clock_timestamp());
    CREATE TABLE payroll_runs (period_month date, paid_at timestamptz, total_amount numeric);
    -- The kept months: who was asked about, said back; IR's cannot be told once 'broken' has a row.
    CREATE TABLE broken (it text);
    CREATE FUNCTION public.commission_month_kept(p_sub uuid, p_month date, p_build text, p_tables text[], p_functions text[], p_staff uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $f$ BEGIN
      IF p_sub = '${IR}' AND EXISTS (SELECT 1 FROM public.broken) THEN RAISE EXCEPTION 'cannot be told'; END IF;
      RETURN jsonb_build_object('asked', concat_ws(' ', p_month, p_build, p_tables::text, p_functions::text, p_staff)); END $f$;
    -- The five readers of the open, each DEFINER on production and asking for itself who is calling.
    CREATE FUNCTION public.member_data_snapshot(p_full boolean) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $f$ BEGIN
      IF EXISTS (SELECT 1 FROM public.broken WHERE it = 'snapshot') THEN RAISE EXCEPTION 'Member account access is not enabled' USING ERRCODE = '42501'; END IF; RETURN jsonb_build_object('full', p_full); END $f$;
    CREATE FUNCTION public.notifications_mine(p_limit integer DEFAULT 50) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $f$ BEGIN
      IF EXISTS (SELECT 1 FROM public.broken WHERE it = 'notices') THEN RAISE EXCEPTION 'no'; END IF; RETURN jsonb_build_object('limit', p_limit); END $f$;
    CREATE FUNCTION public.my_login_is_personal() RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $f$ BEGIN
      IF EXISTS (SELECT 1 FROM public.broken WHERE it = 'personal') THEN RAISE EXCEPTION 'no'; END IF; RETURN true; END $f$;
    CREATE FUNCTION public.member_share_requests(p_staff uuid DEFAULT NULL, p_sub_department uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $f$ BEGIN
      IF EXISTS (SELECT 1 FROM public.broken WHERE it = 'shares') THEN RAISE EXCEPTION 'no'; END IF; RETURN jsonb_build_array('share', p_staff, p_sub_department); END $f$;
    CREATE FUNCTION public.member_not_mine_requests(p_staff uuid DEFAULT NULL, p_sub_department uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $f$ BEGIN
      IF EXISTS (SELECT 1 FROM public.broken WHERE it = 'notMine') THEN RAISE EXCEPTION 'no'; END IF; RETURN jsonb_build_array('not mine', p_staff, p_sub_department); END $f$;
  `)
  await db.exec(sql)
  await db.exec(sql) // a second run changes nothing

  // ── My income ──
  await db.exec(`
    INSERT INTO comm_sub_departments VALUES ('${FAIR}', 'Fair'), ('${IR}', 'IR'), ('${DC}', 'DC');
    INSERT INTO comm_cutovers VALUES ('${FAIR}', '2026-11-01');
    INSERT INTO comm_schemes (id, sub_department_id, is_active, effective_to, margin_penalty_from) VALUES
      ('${id(21)}', '${FAIR}', true, NULL, '2026-12-01'), ('${id(22)}', '${IR}', true, NULL, NULL), ('${id(23)}', '${DC}', true, NULL, NULL),
      ('${id(24)}', '${FAIR}', false, NULL, '2020-01-01'), ('${id(25)}', '${IR}', true, '2026-06-30', NULL);
    INSERT INTO comm_hierarchy (scheme_id, staff_id, effective_from, effective_to) VALUES ('${id(21)}', '${ME}', '2026-01-01', NULL), ('${id(22)}', '${ME}', '2026-09-01', NULL), ('${id(23)}', '${YOU}', '2026-01-01', NULL);
    INSERT INTO hr_staff_costs VALUES ('${ME}', 1700.00, '2026-01-15', NULL, 'A', 'first', 'KA1', 2, false, 'pcb', NULL, 'PRIVATE'), ('${YOU}', 9999, NULL, NULL, 'A', 'first', 'KA1', 0, false, 'pcb', 5, 'PRIVATE');
    INSERT INTO hr_monthly_payroll (staff_id, period_month, status, basic_salary, commission_amount, gross, net, bank_account)
      SELECT '${ME}', (date '2025-06-01' + n * interval '1 month')::date, 'paid', 1700, 100.10 + n, 2000, 1900.55, 'PRIVATE' FROM generate_series(0, 17) n;
    INSERT INTO hr_monthly_payroll (staff_id, period_month, status, net) VALUES ('${YOU}', '2026-12-01', 'paid', 1);
    INSERT INTO revenue_pay_lines (staff_id, period_month, kind, description, amount, sort_order) VALUES ('${ME}', '2027-01-01', 'deduct', NULL, 20.5, 2), ('${ME}', '2027-01-01', 'add', 'Fuel', 30, 1), ('${ME}', '2026-12-01', 'add', 'Old', 1, 1), ('${YOU}', '2027-01-01', 'add', 'Theirs', 1, 1);
    INSERT INTO payroll_runs SELECT (date '2025-06-01' + n * interval '1 month')::date, CASE WHEN n < 18 THEN '2026-12-07T01:02:03.456Z'::timestamptz END, 777 FROM generate_series(0, 19) n;
  `)
  const facts = (month, staff = ME, sub = FAIR) => as('service_role', `SELECT public.member_income_facts($1, $2, $3, 'dpl_A', ARRAY['t1', 't2'], ARRAY['f1'])`, [sub, month, staff])
  /** What the question it stands for answered, as PostgREST puts it. */
  const asked = async (text, params = []) => (await db.query(`SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') AS a FROM (${text}) x`, params)).rows[0].a

  let f = await facts('2027-01-01')
  check(Object.keys(f).sort(), ['close', 'closedElsewhere', 'firstPaid', 'kept', 'lines', 'liveElsewhere', 'payroll', 'runs', 'scheme', 'staff'], 'these parts and no other')
  check([f.firstPaid, f.close], ['2026-11-01', null], 'when the portal began to pay them, and no close yet')
  check([f.scheme], await asked(`SELECT enable_kpi, enable_margin_incentive, margin_penalty_from, enable_override, enable_group_incentive FROM comm_schemes WHERE sub_department_id = $1 AND is_active AND effective_to IS NULL`, [FAIR]), 'the running scheme’s switches, not an old one’s')
  check([f.staff], await asked(`SELECT basic_salary, hire_date, resignation_date, epf_category, socso_category, pcb_category, children_count, is_epf_exempt, tax_mode, withholding_rate FROM hr_staff_costs WHERE id = $1`, [ME]), 'their record, and nothing of it that was not asked')
  check(f.payroll, await asked(`SELECT period_month, status, basic_salary, commission_amount, gross, net, statutory_allowance, non_statutory_allowance, ot_amount, deduction_amount, skbbk_amount, prorata_days_worked, prorata_days_in_month,
    epf_er, epf_ee, socso_er, socso_ee, eis_er, eis_ee, pcb, commission_adjustment_amount FROM hr_monthly_payroll WHERE staff_id = $1 ORDER BY period_month DESC LIMIT 13`, [ME]), 'their last thirteen months, newest first, nobody else’s')
  check([f.payroll.length, f.payroll[0].period_month, f.payroll[0].commission_amount], [13, '2026-11-01', 117.1], 'to the sen')
  check(f.lines, [{ kind: 'add', description: 'Fuel', amount: 30 }, { kind: 'deduct', description: null, amount: 20.5 }], 'that month’s pay lines, in HR’s order')
  await db.exec(`INSERT INTO revenue_pay_lines (id, staff_id, period_month, kind, description, amount, sort_order, created_at) VALUES ('${id(2)}', '${ME}', '2026-10-01', 'add', 'put in first', 1, 1, '2026-11-01'), ('${id(1)}', '${ME}', '2026-10-01', 'add', 'put in second', 1, 1, '2026-11-02')`)
  check((await facts('2026-10-01')).lines.map(l => l.description), ['put in first', 'put in second'], 'two that share a place stand as HR put them in')
  check(f.runs, await asked(`SELECT period_month, paid_at FROM payroll_runs WHERE paid_at IS NOT NULL ORDER BY period_month DESC LIMIT 13`), 'the last thirteen months paid')
  check(JSON.stringify(f).includes('PRIVATE'), false, 'no NRIC and no account number')
  check([f.liveElsewhere, f.closedElsewhere], [[{ sub: IR, name: 'IR' }], []], 'where else they sit')
  check(f.kept, Object.fromEntries([FAIR, IR].map(s => [s, { asked: `2027-01-01 dpl_A {t1,t2} {f1} ${ME}` }])), 'the kept answer of each live month, asked with the very tables, build and person')

  await db.exec(`INSERT INTO broken VALUES ('ir')`)
  f = await facts('2027-01-01')
  check([Object.keys(f.kept), f.payroll.length, f.liveElsewhere.length], [[FAIR], 13, 1], 'one month that cannot be told takes nothing else with it')
  await db.exec(`DELETE FROM broken`)

  // Closed here: the close stands, and its own month is not asked for. Closed there: its figure, and no live month.
  await db.exec(`INSERT INTO comm_salesperson_closes (sub_department_id, period_month, staff_id, total_commission, statement) VALUES ('${FAIR}', '2026-12-01', '${ME}', 500.25, '{"lines": [1]}'), ('${IR}', '2026-12-01', '${ME}', 88.8, NULL), ('${FAIR}', '2026-12-01', '${YOU}', 1, NULL)`)
  f = await facts('2026-12-01')
  check([f.close], await asked(`SELECT closed_at, summary, statement, deferred_orders, staff_id, period_month, payout_parts FROM comm_salesperson_closes WHERE sub_department_id = $1 AND period_month = '2026-12-01' AND staff_id = $2 AND reopened_at IS NULL`, [FAIR, ME]), 'their own close')
  check([f.kept, f.liveElsewhere, f.closedElsewhere], [{}, [], [{ sub: IR, name: 'IR', amount: 88.8 }]], 'closed on both sides: nothing live is asked for')
  await db.exec(`UPDATE comm_salesperson_closes SET reopened_at = now() WHERE staff_id = '${ME}'`)
  f = await facts('2026-12-01')
  check([f.close, Object.keys(f.kept).sort(), f.closedElsewhere], [null, [FAIR, IR].sort(), []], 'a close taken back is none')
  await db.exec(`UPDATE comm_salesperson_closes SET reopened_at = NULL`)

  // From before the portal paid: the engine's own working of it, close or no close. No cutover at all: never by hand.
  await db.exec(`UPDATE comm_cutovers SET first_paid_month = '2027-01-01'`)
  check(Object.keys((await facts('2026-12-01')).kept), [FAIR], 'a month paid by hand is the engine’s though it is closed')
  check(Object.keys((await facts('2027-01-01')).kept).sort(), [FAIR, IR].sort(), 'the first month the portal pays is not by hand')
  await db.exec(`UPDATE comm_cutovers SET first_paid_month = '2026-12-01'`)
  check((await facts('2026-12-01')).kept, {}, 'closed in the first month the portal pays: the close stands')
  await db.exec(`DELETE FROM comm_cutovers WHERE true`)
  f = await facts('2026-12-01')
  check([f.firstPaid, f.kept], [null, {}], 'no cutover: the close stands')

  // A seat counts for the months it stood in; a directorship without a seat counts; an ended scheme and somebody else's seat do not.
  await db.exec(`UPDATE comm_hierarchy SET effective_from = '2026-10-02', effective_to = '2026-10-31' WHERE staff_id = '${ME}' AND scheme_id = '${id(22)}'; INSERT INTO comm_hierarchy (scheme_id, staff_id, effective_from) VALUES ('${id(25)}', '${ME}', '2026-01-01')`)
  for (const [month, there] of [['2026-09-01', []], ['2026-10-01', [IR]], ['2026-11-01', []]]) check((await facts(month)).liveElsewhere.map(s => s.sub), there, `a seat from 2 to 31 October, in ${month}`)
  await db.exec(`INSERT INTO comm_director_pay VALUES ('${id(23)}', '${ME}')`)
  check((await facts('2026-11-01')).liveElsewhere, [{ sub: DC, name: 'DC' }], 'a directorship')
  f = await facts('2026-11-01', YOU, DC)
  check([f.liveElsewhere, Object.keys(f.kept), f.scheme.enable_kpi, f.payroll.length], [[], [DC], true, 1], 'somebody else: theirs alone')
  f = await facts('2026-11-01', id(99))
  check([f.staff, f.close, f.payroll, f.lines, f.liveElsewhere], [null, null, [], [], []], 'nobody has nothing')

  // ── The open ──
  const open = () => as('authenticated', 'SELECT public.member_opening()')
  const ALL = { snapshot: { full: false }, notices: { limit: 50 }, personal: true, shares: ['share', null, null], notMine: ['not mine', null, null] }
  check(await open(), ALL, 'each part is its reader’s own answer, for the caller')
  for (const part of ['notices', 'personal', 'shares', 'notMine']) {
    await db.query('INSERT INTO broken VALUES ($1)', [part])
    const { [part]: _, ...rest } = ALL
    check(await open(), rest, `${part} refused: that part is not there, and every other is`)
    await db.exec('DELETE FROM broken')
  }
  await db.exec(`INSERT INTO broken VALUES ('snapshot')`)
  const { snapshot: _, ...rest } = ALL
  check(await open(), { ...rest, refused: 'Member account access is not enabled' }, 'the snapshot refused: in its own words, and the bell still comes')
  await db.exec('DELETE FROM broken')

  // ── Who may ask ──
  const grantees = async fn => (await db.query(`SELECT coalesce(r.rolname, 'PUBLIC') AS who FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE p.proname = $1 AND a.grantee <> p.proowner ORDER BY 1`, [fn])).rows.map(r => r.who)
  check([await grantees('member_income_facts'), await grantees('member_opening')], [['service_role'], ['authenticated']], 'the server’s alone; a signed-in person’s alone')
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(() => as(role, `SELECT public.member_income_facts($1, '2027-01-01', $2, 'b', '{}', '{}')`, [FAIR, ME]), { code: '42501' }, `${role} may not ask for somebody’s pay`)
    checks++
  }
  const how = (await db.query(`SELECT proname, prosecdef, provolatile, prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql') AS plpgsql FROM pg_proc WHERE proname IN ('member_income_facts', 'member_opening') ORDER BY 1`)).rows
  check(how.map(h => [h.proname, h.prosecdef, h.provolatile, h.plpgsql]), [['member_income_facts', false, 's', true], ['member_opening', false, 's', true]], 'as whoever asks, changing nothing')
  console.log(`today asks less: ${checks} checks passed`)
} finally {
  await db.close()
}
