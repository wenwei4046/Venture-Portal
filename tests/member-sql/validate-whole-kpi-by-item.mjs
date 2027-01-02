// Local PostgreSQL regression for 20270108120000 — the whole sub-department's KPI items by their own names (2027-01-02;
// found beside the user's picture of the KPI card: all of Fair read "TRION … 12" as the most sold while WEAVE had 28).
//
// Production's member_principal_department_insight (whole-kpi-by-item-production.sql, md5-checked) over stand-ins: the
// bills, their facts and what each hits are rows here. The migration then runs VERBATIM, twice. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const lf = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { none: undefined })[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}

const FAIR = id(1), SCHEME = id(2), SALLY = id(31), ZACK = id(32)
const SIG = 'public.member_principal_department_insight(uuid, text, text)'

try {
  await db.exec(`
    CREATE TABLE comm_sub_departments(id uuid PRIMARY KEY, name text);
    CREATE TABLE comm_schemes(id uuid PRIMARY KEY, enable_kpi boolean NOT NULL);
    CREATE TABLE comm_brands(id uuid PRIMARY KEY, scheme_id uuid, code text, own_scheme boolean, is_active boolean);
    CREATE TABLE comm_kpi_items(id uuid PRIMARY KEY, scheme_id uuid, brand_id uuid, source text, option_value text, product_code text, product_name text,
      effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE comm_kpi_thresholds(scheme_id uuid, min_qty integer, effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE comm_hierarchy(staff_id uuid, scheme_id uuid, title_id uuid, upline_staff_id uuid, effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE hr_staff_costs(id uuid PRIMARY KEY, employee_name text, status text NOT NULL DEFAULT 'active', title_id uuid);
    CREATE TABLE titles(id uuid PRIMARY KEY, name text);
    CREATE TABLE bills(order_id uuid, staff_id uuid, day date, cleared boolean NOT NULL DEFAULT true, revenue numeric NOT NULL, part numeric NOT NULL DEFAULT 1);
    CREATE TABLE hits(order_id uuid, item_id uuid, qty numeric);

    CREATE FUNCTION member_principal_department_scheme(uuid) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${SCHEME}'::uuid $$;
    CREATE FUNCTION member_insight_window(p_from text, p_until text) RETURNS daterange LANGUAGE sql STABLE AS
      $$ SELECT daterange((p_from || '-01')::date, ((p_until || '-01')::date + interval '1 month')::date) $$;
    -- A holder's part of a bill carries that part of its units.
    CREATE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date) RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric, kpi_qty numeric) LANGUAGE sql STABLE AS
      $$ SELECT b.order_id, b.staff_id, b.cleared, b.revenue, b.part * coalesce((SELECT sum(h.qty) FROM hits h WHERE h.order_id = b.order_id), 0) FROM bills b WHERE b.day >= p_from AND b.day < p_until $$;
    CREATE FUNCTION member_scoreboard_range(p_scheme uuid, p_from date, p_until date)
      RETURNS TABLE(staff_id uuid, order_count integer, sales numeric, held numeric, kpi_qty numeric, margin_revenue numeric, margin_cost numeric, blind_orders integer, last_order date) LANGUAGE sql STABLE AS
      $$ SELECT f.staff_id, count(*) FILTER (WHERE f.cleared)::integer, coalesce(sum(f.revenue) FILTER (WHERE f.cleared), 0), coalesce(sum(f.revenue) FILTER (WHERE NOT f.cleared), 0),
           coalesce(sum(f.kpi_qty) FILTER (WHERE f.cleared), 0), 0::numeric, 0::numeric, 0, NULL::date FROM member_order_facts(p_scheme, p_from, p_until) f GROUP BY f.staff_id $$;
    -- What a bill hits, of the items in force on the day asked.
    CREATE FUNCTION comm_kpi_hits(p_scheme uuid, p_orders uuid[], p_at date) RETURNS TABLE(order_id uuid, line_id uuid, item_id uuid, qty numeric, unit_amount numeric) LANGUAGE sql STABLE AS
      $$ SELECT h.order_id, NULL::uuid, h.item_id, h.qty, 50::numeric FROM hits h JOIN comm_kpi_items k ON k.id = h.item_id
          WHERE h.order_id = ANY (p_orders) AND k.effective_from <= p_at AND (k.effective_to IS NULL OR k.effective_to >= p_at) $$;
    INSERT INTO comm_sub_departments VALUES ('${FAIR}', 'Fair');
    INSERT INTO comm_schemes VALUES ('${SCHEME}', true);
    INSERT INTO comm_kpi_thresholds(scheme_id, min_qty) VALUES ('${SCHEME}', 10);
    INSERT INTO hr_staff_costs(id, employee_name) VALUES ('${SALLY}', 'SALLY'), ('${ZACK}', 'ZACK');
    INSERT INTO comm_hierarchy(staff_id, scheme_id) VALUES ('${SALLY}', '${SCHEME}'), ('${ZACK}', '${SCHEME}');
    INSERT INTO comm_kpi_items(id, scheme_id, source, option_value, product_code, product_name) VALUES
      ('${id(51)}', '${SCHEME}', 'option', 'WEAVE', NULL, 'WEAVE · Sofa fabric'),
      ('${id(52)}', '${SCHEME}', 'sku', NULL, 'TRION (A) (HB STR)-(K)', 'TRION (A) (HB STR) BEDFRAME (6FT) (183X190CM)'),
      ('${id(53)}', '${SCHEME}', 'option', 'HB Straight', NULL, '  '),
      ('${id(54)}', '${SCHEME}', 'sku', NULL, ' PILLOW-M ', NULL);
  `)
  const bill = async (n, staff, day, hits = [], { cleared = true, share = null } = {}) => {
    if (share) for (const [who, part] of share) await q(`INSERT INTO bills VALUES ($1, $2, $3, $4, 1000, $5)`, [id(n), who, day, cleared, part])
    else await q(`INSERT INTO bills VALUES ($1, $2, $3, $4, 1000, 1)`, [id(n), staff, day, cleared])
    for (const [item, qty] of hits) await q(`INSERT INTO hits VALUES ($1, $2, $3)`, [id(n), id(item), qty])
  }
  await bill(101, SALLY, '2026-12-05', [[51, 1], [52, 2]])
  await bill(102, ZACK, '2026-12-24', [[51, 2]])
  await bill(103, null, '2026-12-26', [[51, 1], [54, 1]], { share: [[SALLY, 0.5], [ZACK, 0.5]] })
  await bill(104, ZACK, '2026-12-28', [[53, 1]])
  await bill(105, ZACK, '2026-12-30', [[51, 9]], { cleared: false })   // below its deposit
  await bill(106, ZACK, '2026-11-20', [[52, 1]])
  await bill(107, SALLY, '2026-10-20')

  await db.exec(await lf('./whole-kpi-by-item-production.sql'))
  const md5Of = () => one(`SELECT md5(replace(prosrc, E'\\r', '')) FROM pg_proc WHERE oid = to_regprocedure($1)`, [SIG])
  check(await md5Of(), 'd183435dcd706a9ff8cb6148aae02237', "the fixture is production's body")
  const ask = async (from, until = from) => one(`SELECT ${SIG.replace(/\(.*/, '')}($1, $2, $3)`, [FAIR, from, until])
  const plain = ({ asOf, kpi: { items, ...kpi }, ...rest }) => ({ ...rest, kpi })
  const before = { dec: await ask('2026-12'), oct: await ask('2026-10'), quarter: await ask('2026-10', '2026-12') }
  check('items' in before.dec.kpi, false, 'before: the whole names no item')

  const migration = await lf('../../supabase/migrations/20270108120000_whole_kpi_by_item.sql')
  await db.exec(migration)
  await db.exec(migration)
  checks++
  check(await md5Of(), migration.match(/IS DISTINCT FROM '([0-9a-f]{32})' THEN\n {4}RAISE EXCEPTION 'Not the body/)[1], 'what stands is what the migration says it makes')

  const dec = await ask('2026-12')
  check(dec.kpi.items.map(i => [i.label, Number(i.quantity)]), [
    ['WEAVE · Sofa fabric', 4], ['TRION (A) (HB STR) BEDFRAME (6FT) (183X190CM)', 2], ['HB Straight', 1], ['PILLOW-M', 1],
  ], 'every cleared bill of the month, by the item: its name, else its option, else its code; a shared bill once')
  check(dec.kpi.items.reduce((sum, i) => sum + Number(i.quantity), 0), Number(dec.team.kpiQty), 'they add up to the units the whole sold')
  check((await ask('2026-10')).kpi.items, null, 'a month with none')
  check((await ask('2026-10', '2026-12')).kpi.items, null, "several months': each month has its own items")
  for (const [name, [from, until]] of Object.entries({ dec: ['2026-12', '2026-12'], oct: ['2026-10', '2026-10'], quarter: ['2026-10', '2026-12'] })) {
    check(plain(await ask(from, until)), plain(before[name]), `${name}: everything else as it was`)
  }
  await db.exec(`UPDATE comm_kpi_items SET effective_to = '2026-12-15' WHERE id = '${id(51)}'`)
  check((await ask('2026-12')).kpi.items[0].label, 'TRION (A) (HB STR) BEDFRAME (6FT) (183X190CM)', "the items in force on the month's last day, as a person's")

  await db.exec(`CREATE OR REPLACE FUNCTION public.member_principal_department_insight(p_sub_department uuid, p_from text, p_until text)
    RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ BEGIN RETURN '{}'::jsonb; END $f$`)
  await assert.rejects(() => db.exec(migration), /is md5 [0-9a-f]{32}, not the body this migration was written from/, 'a changed body is refused')
  await db.exec('ROLLBACK')
  checks++

  console.log(`PASS: ${checks} checks of the whole sub-department's KPI items. Production's body (md5-checked) + the real migration 20270108120000 (twice); synthetic surroundings. No live database connection.`)
} finally {
  await db.close()
}
