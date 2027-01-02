// Local PostgreSQL regression for 20270108110000 — an Arena board is one Monday–Sunday week of a fair, seven days at most
// (2027-01-02; the user, of the Highest Fair Record: "我们是 by 星期的 … 星期一到星期日 … Solo Fair 本身跨星期的话，它那个成绩其实是
// 计算 by week 的") — and, on top of it, 20270108130000: the days before the weekend at a fair of several weeks and the
// weekend at another are two events ("他第二个星期做 3 天，而 weekend 那边又会做另外一个 fair … 这样他在那个 week 就有两个 event").
//
// Production's bodies, out of the migrations that made them and md5-checked: the brand weeks and the kept booths
// (20261114060000, then 20270103040000 verbatim), the Arena's history (20261114110000), and the two readers of a claim's
// booth (20261012150000). The migration then runs VERBATIM, twice. member_order_facts is a stand-in (each bill whole, its
// deposit cleared). The world is laid out in the weeks before the office's today, so every fair of it is over: a standing
// booth that ran two weekends and closed on a Thursday, as 2990s' did on 31 December, with fairs beside it. Under test: no
// board is over seven days and no bill is lost; who scores in each week; and that no brand week and no claim moved.
// No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const db = new PGlite({ extensions: { btree_gist } })
const read = async name => (await readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { none: undefined })[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}

/** One function as a migration made it, held to the md5 production answers. */
async function production(file, name, md5) {
  const [whole, , body] = (await read(file)).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([^$]*?\\bAS (\\$\\w*\\$)([\\s\\S]*?)\\1;?`))
  check(createHash('md5').update(body).digest('hex'), md5, `${name} is the body production runs`)
  return whole.endsWith(';') ? whole : `${whole};`
}

const FAIR = id(1), SCHEME = id(2), BATCH = id(12), TITLE = id(20)
const ZACK = id(31), ETHAN = id(32), SHU_HUI = id(33), SALLY = id(34), MELVIN = id(35), ANTHONY = id(36), LUCAS = id(37), JASON = id(38)
// The second migration's: nothing of theirs is in the world before it.
const SHELDON = id(39), LOUIS = id(40), CHEA_HUAN = id(41), WEI_PIN = id(42), KAR_JIUN = id(43), RACHAEL = id(44), PEI_FEN = id(45)
const NAMES = { [ZACK]: 'ZACK', [ETHAN]: 'ETHAN', [SHU_HUI]: 'SHU HUI', [SALLY]: 'SALLY', [MELVIN]: 'MELVIN', [ANTHONY]: 'ANTHONY', [LUCAS]: 'LUCAS', [JASON]: 'JASON',
  [SHELDON]: 'SHELDON', [LOUIS]: 'LOUIS', [CHEA_HUAN]: 'CHEA HUAN', [WEI_PIN]: 'WEI PIN', [KAR_JIUN]: 'KAR JIUN', [RACHAEL]: 'RACHAEL', [PEI_FEN]: 'PEI FEN' }

try {
  await db.exec(`
    CREATE EXTENSION btree_gist;
    CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE anon;
    CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_reason text DEFAULT NULL)
      RETURNS void LANGUAGE sql AS $$ SELECT $$;

    CREATE TABLE comm_venues(venue_key text PRIMARY KEY, display_name text NOT NULL, canonical_key text);
    CREATE TABLE comm_organisers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
    CREATE TABLE comm_venue_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_key text NOT NULL, period_month date NOT NULL,
      organiser_id uuid, erp_organiser_text text, start_date date, end_date date, erp_project_ids integer[] NOT NULL DEFAULT '{}');
    CREATE TABLE sales_import_batches(id uuid PRIMARY KEY, sub_department_id uuid NOT NULL, period_month date NOT NULL,
      status text NOT NULL DEFAULT 'committed');
    CREATE TABLE sales_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL, period_month date NOT NULL,
      order_no text NOT NULL, order_date date NOT NULL, staff_id uuid, cancelled boolean NOT NULL DEFAULT false, brand_code text,
      amount numeric NOT NULL DEFAULT 0, fair_event_id uuid, fair_source text, raw jsonb);
    CREATE TABLE erp_booths(erp_project_id bigint PRIMARY KEY, brand_code text, venue text, venue_key text, organizer text,
      start_date date NOT NULL, end_date date NOT NULL, status text NOT NULL DEFAULT 'confirmed', event_type text);
    CREATE TABLE erp_booth_staff(erp_project_id bigint NOT NULL, erp_salesperson_id text, name text);
    CREATE TABLE erp_attendance_deliveries(applied_at timestamptz);
    CREATE TABLE comm_agent_aliases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid NOT NULL, erp_salesperson_id text);
    CREATE TABLE titles(id uuid PRIMARY KEY, name text, is_department_head boolean NOT NULL DEFAULT false);
    CREATE TABLE hr_staff_costs(id uuid PRIMARY KEY, employee_name text NOT NULL, status text NOT NULL DEFAULT 'active', title_id uuid);
    CREATE TABLE comm_schemes(id uuid PRIMARY KEY, sub_department_id uuid NOT NULL, is_active boolean NOT NULL DEFAULT true,
      effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE comm_hierarchy(staff_id uuid NOT NULL, scheme_id uuid NOT NULL, title_id uuid,
      effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);

    CREATE FUNCTION organiser_key(p_name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(upper(btrim(p_name)), '') $$;
    CREATE FUNCTION erp_sync_brand_code(text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(upper(btrim($1)), '') $$;
    CREATE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ SELECT o.id, o.staff_id, true, o.amount FROM sales_orders o WHERE NOT o.cancelled $$;
    CREATE FUNCTION public.member_arena_week_closes_on(p_week date) RETURNS date LANGUAGE sql STABLE AS $$ SELECT p_week + 9 $$;

    -- HR's grid asks who may, for the month's Fridays and for the roster; who reads is not under test.
    CREATE FUNCTION member_admin_brand_weeks_scheme(uuid) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${SCHEME}'::uuid $$;
    CREATE FUNCTION member_arena_clean_week_picks(text, jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE FUNCTION member_arena_month_fridays(p_month date) RETURNS date[] LANGUAGE sql STABLE AS
      $$ SELECT array_agg(d::date ORDER BY d) FROM generate_series(p_month::timestamp, p_month::timestamp + interval '1 month - 1 day', interval '1 day') d WHERE extract(isodow FROM d) = 5 $$;
    CREATE FUNCTION member_admin_brand_weeks_roster(p_scheme uuid) RETURNS TABLE(staff_id uuid, name text, title text, has_login boolean) LANGUAGE sql STABLE AS
      $$ SELECT s.id, s.employee_name, 'Revenue Specialist', true FROM hr_staff_costs s JOIN comm_hierarchy h ON h.staff_id = s.id WHERE h.scheme_id = p_scheme $$;
  `)
  await db.exec('SET check_function_bodies = off')
  await db.exec(await production('20261114060000_booth_every_weekend.sql', 'member_erp_brand_weeks', '1e03815e94580339bbcea0ce43aa01ff'))
  for (const [file, name, md5] of [
    ['20261114110000_arena_booth_every_weekend.sql', 'member_arena_booth_history_for_staff', '1b0a242f00643f9974e6ce3344160422'],
    ['20261012150000_brand_weeks_from_the_erp.sql', 'member_claim_brand_week', 'c3f63780bab4312fd8efdd83c0042f8e'],
    ['20261012150000_brand_weeks_from_the_erp.sql', 'member_admin_brand_weeks', 'da8a1cca264f11028e8b4c08cb8e1956'],
  ]) await db.exec(await production(file, name, md5))
  await db.exec('SET check_function_bodies = on')
  await db.exec(await read('20270103040000_arena_booths_kept.sql'))
  const md5Of = sig => one(`SELECT md5(replace(prosrc, E'\\r', '')) FROM pg_proc WHERE oid = to_regprocedure($1)`, [sig])
  const WEEKS = 'public.member_erp_brand_weeks(uuid, uuid)'
  check(await md5Of(WEEKS), '4d70932247cb990ffd6316c02c9777c6', "the brand weeks are production's (20270103040000)")

  // ── The world, in the weeks before the office's ──────────────────────────
  const monday = await one(`SELECT (date_trunc('week', ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::timestamp)::date)::text`)
  const day = n => new Date(Date.parse(`${monday}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  // The three weeks it happens in, by their Fridays: the booth's first weekend, its last, and the week of its last days.
  const FIRST = day(-24), LAST = day(-17), AFTER = day(-10)
  await q(`INSERT INTO titles VALUES ($1, 'Revenue Specialist', false)`, [TITLE])
  await q(`INSERT INTO comm_schemes(id, sub_department_id) VALUES ($1, $2)`, [SCHEME, FAIR])
  await q(`INSERT INTO sales_import_batches VALUES ($1, $2, $3)`, [BATCH, FAIR, `${day(-20).slice(0, 7)}-01`])
  for (const [staff, name] of Object.entries(NAMES)) {
    await q(`INSERT INTO hr_staff_costs(id, employee_name, title_id) VALUES ($1, $2, $3)`, [staff, name, TITLE])
    await q(`INSERT INTO comm_agent_aliases(staff_id, erp_salesperson_id) VALUES ($1, $2)`, [staff, `sp-${name}`])
    await q(`INSERT INTO comm_hierarchy(staff_id, scheme_id, title_id) VALUES ($1, $2, $3)`, [staff, SCHEME, TITLE])
  }
  const fair = async (n, venue, project, brand, from, to, listed, type = 'exhibition') => {
    await q(`INSERT INTO comm_venues VALUES ($1, $1, NULL)`, [venue])
    await q(`INSERT INTO comm_venue_events(id, venue_key, period_month, erp_organiser_text, start_date, end_date, erp_project_ids) VALUES ($1, $2, $3, 'MALL MGMT', $4, $5, ARRAY[$6::integer])`,
      [id(n), venue, `${day(from).slice(0, 7)}-01`, day(from), day(to), project])
    await q(`INSERT INTO erp_booths(erp_project_id, brand_code, venue, venue_key, organizer, start_date, end_date, event_type) VALUES ($1, $2, $3, $3, 'MALL MGMT', $4, $5, $6)`,
      [project, brand, venue, day(from), day(to), type])
    for (const staff of listed) await q(`INSERT INTO erp_booth_staff VALUES ($1, $2, $3)`, [project, `sp-${NAMES[staff]}`, NAMES[staff]])
    return { id: id(n), brand, venue, project }
  }
  // 2990s' standing booth: a Thursday, two weekends, and a Monday to a Thursday after them — an exhibition, the ERP says.
  const PENANG = await fair(51, 'PENANG', 2289, '2990S', -25, -11, [ZACK, ETHAN, SHU_HUI])
  const STARLING = await fair(52, 'STARLING', 2229, 'AKEMI', -17, -15, [ETHAN], 'solo')
  const MID_VALLEY = await fair(53, 'MID VALLEY', 301, 'AKEMI', -10, -8, [SHU_HUI])
  // Fairs that end past their Sunday: four days to a Monday, seven to a Wednesday, and eight.
  const PISA = await fair(54, 'PISA', 61, 'AKEMI', -17, -14, [ANTHONY])
  const KLUANG = await fair(55, 'KLUANG', 62, 'AKEMI', -18, -12, [LUCAS], 'solo')
  const KULAI = await fair(56, 'KULAI', 63, 'AKEMI', -19, -12, [JASON], 'solo')

  let n = 0
  const bill = (staff, at, sold, amount, { pick = true, keyed = sold } = {}) => q(
    `INSERT INTO sales_orders(batch_id, period_month, order_no, order_date, staff_id, brand_code, amount, fair_event_id, fair_source, raw)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [BATCH, `${day(sold).slice(0, 7)}-01`, `B${++n}`, day(keyed), staff, at.brand, amount, at.id, pick ? 'erp' : 'venue_match',
      JSON.stringify(pick ? { fair: { projectId: at.project, brand: at.brand, status: 'confirmed', fairDate: day(sold) } } : {})])
  // ZACK: the whole run at Penang.
  await bill(ZACK, PENANG, -24, 1000)
  await bill(ZACK, PENANG, -17, 4000)
  await bill(ZACK, PENANG, -15, 5000, { keyed: -13 })   // sold on the Sunday, keyed after it: the weekend's
  await bill(ZACK, PENANG, -14, 3000)
  await bill(ZACK, PENANG, -11, 2000, { keyed: -5 })    // sold on the last day, keyed the week after
  // ETHAN, listed at both: one bill at The Starling that weekend, three at Penang on its last days.
  await bill(ETHAN, STARLING, -16, 2500)
  for (const amount of [2000, 2300, 2700]) await bill(ETHAN, PENANG, -13, amount)
  // SHU HUI: Penang to its last Monday, Mid Valley from the Friday.
  await bill(SHU_HUI, PENANG, -16, 1500)
  await bill(SHU_HUI, PENANG, -14, 800)
  await bill(SHU_HUI, MID_VALLEY, -9, 600)
  // SALLY, listed nowhere: The Starling that weekend, two bills at Penang on its last days.
  await bill(SALLY, STARLING, -15, 3300)
  await bill(SALLY, PENANG, -13, 1100)
  await bill(SALLY, PENANG, -12, 1200)
  // MELVIN, listed nowhere, at Penang on its last day alone; the ERP named no booth on his bill.
  await bill(MELVIN, PENANG, -11, 900, { pick: false })
  await bill(ANTHONY, PISA, -17, 6000)
  await bill(ANTHONY, PISA, -14, 1000)
  await bill(LUCAS, KLUANG, -17, 700)
  await bill(LUCAS, KLUANG, -12, 750)
  await bill(JASON, KULAI, -18, 2000)
  await bill(JASON, KULAI, -12, 3100)

  const plain = ({ asOf, ...rest }) => rest
  const historyOf = async () => plain(await one(`SELECT member_arena_booth_history_for_staff($1, $2)`, [FAIR, SCHEME]))
  const people = e => e.people.map(p => `${p.name} ${Number(p.sales)}${p.scoring ? '' : ' no points'}${p.source === 'auto' ? ' auto' : ''}`).join(', ')
  const boards = h => h.events.map(e => `${e.venue} ${e.start}…${e.end} week ${e.week}: ${people(e)}`)
  const at = (h, venue, week) => h.events.find(e => e.venue === venue && e.week === week)
  const days = e => (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000 + 1
  const sold = h => h.events.reduce((sum, e) => sum + e.people.reduce((s, p) => s + Number(p.sales), 0), 0)
  /** Every claim's booth there could be: each person, each of the weeks. */
  const claims = async () => Object.fromEntries(await Promise.all(Object.entries(NAMES).flatMap(([staff, name]) => [FIRST, LAST, AFTER].map(async week =>
    [`${name} ${week}`, await one(`SELECT member_claim_brand_week($1, $2, $3)`, [staff, FAIR, week])]))))
  const months = [...new Set([FIRST, LAST, AFTER].map(w => w.slice(0, 7)))]
  const grids = async () => Promise.all(months.map(async m => plain(await one(`SELECT member_admin_brand_weeks($1, $2)`, [FAIR, m]))))

  // ── Before ─────────────────────────────────────────────────────────────────
  const before = await historyOf()
  const claimsBefore = await claims()
  const gridsBefore = await grids()
  check([days(at(before, 'PENANG', LAST)), people(at(before, 'PENANG', LAST))],
    [11, 'ETHAN 7000, MELVIN 900 auto, SALLY 2300 auto, SHU HUI 2300, ZACK 14000'], "before: Penang's last weekend and the four days after it, one board of eleven days")
  check(people(at(before, 'STARLING', LAST)), 'ETHAN 2500 no points, SALLY 3300 no points auto',
    "and the last days' bills took the weekend from The Starling")

  // ── The migration, verbatim — twice ────────────────────────────────────────
  const migration = await read('20270108110000_arena_a_week_a_board.sql')
  await db.exec(migration)
  await db.exec(migration)
  checks++
  const MAKES = [...migration.matchAll(/\('(public\.[^']+)', (?:NULL|'([0-9a-f]{32})'), '([0-9a-f]{32})'\)/g)].map(m => [m[1], m[3]])
  check(MAKES.length, 4, 'four functions, each held to its md5')
  for (const [sig, makes] of MAKES) check(await md5Of(sig), makes, `${sig} is what the migration says it makes`)
  check(await md5Of(WEEKS), '4d70932247cb990ffd6316c02c9777c6', 'the brand weeks are untouched')

  // ── After: a week a board ────────────────────────────────────────────────
  const after = await historyOf()
  check(boards(after).sort(), [
    `PENANG ${day(-25)}…${day(-22)} week ${FIRST}: ZACK 1000`,
    `PENANG ${day(-21)}…${day(-15)} week ${LAST}: SHU HUI 1500, ZACK 9000`,
    `PENANG ${day(-14)}…${day(-11)} week ${AFTER}: ETHAN 7000, MELVIN 900 auto, SALLY 2300 auto, SHU HUI 800 no points, ZACK 5000`,
    `STARLING ${day(-17)}…${day(-15)} week ${LAST}: ETHAN 2500, SALLY 3300 auto`,
    `MID VALLEY ${day(-10)}…${day(-8)} week ${AFTER}: SHU HUI 600`,
    `PISA ${day(-17)}…${day(-14)} week ${LAST}: ANTHONY 7000`,
    `KLUANG ${day(-18)}…${day(-12)} week ${LAST}: LUCAS 1450`,
    `KULAI ${day(-19)}…${day(-15)} week ${LAST}: JASON 2000`,
    `KULAI ${day(-14)}…${day(-12)} week ${AFTER}: JASON 3100`,
  ].sort(), "Penang's last days stand alone; ETHAN and SALLY score where they sold that weekend, and on the last days; SHU HUI at Mid Valley")
  check(Math.max(...after.events.map(days)), 7, 'no board is over seven days')
  check([days(at(after, 'PISA', LAST)), days(at(after, 'KLUANG', LAST))], [4, 7], 'Friday to Monday is one fair, and so are seven days to a Wednesday')
  check(days(at(before, 'KULAI', LAST)), 8, '… eight were one board, and are two')
  const written = Number(await one(`SELECT sum(amount) FROM sales_orders`))
  check([sold(before), sold(after)], [written, written], 'every bill is on a board, once, as before')

  // One booth a week for each person, and the ids and months the app reads the boards by.
  const scored = after.events.flatMap(e => e.people.filter(p => p.scoring).map(p => `${p.name} ${e.week}`))
  check(scored.length, new Set(scored).size, 'nobody scores twice in a week')
  check(after.events.filter(e => e.venue === 'PENANG').map(e => e.id), [FIRST, LAST, AFTER].map(w => `${PENANG.id}|2990S|${w}`), "a board is the fair's, the booth's and its week's Friday")
  check(after.events.filter(e => e.venue === 'PENANG' || e.venue === 'KULAI').every(e => e.periodMonth === e.week.slice(0, 7)), true, "each in its Friday's month")

  // The fairs that did not change: every board of theirs to the last field but who scores.
  const unscored = h => h.events.filter(e => !['PENANG', 'KULAI'].includes(e.venue)).map(e => ({ ...e, people: e.people.map(({ scoring, ...p }) => p) }))
  check(unscored(after), unscored(before), 'a fair of seven days or fewer: its id, days, week, month and people as they were')
  check(at(after, 'PISA', LAST), at(before, 'PISA', LAST), "PISA's, a fair of Friday to Monday, whole")
  check([before.offWeekOrders, after.offWeekOrders], [2, 1], "ranked without points: The Starling's two before, SHU HUI's last Monday now")
  check([after.unassignedOrders, after.unassignedSales], [before.unassignedOrders, before.unassignedSales], 'bills with no fair: as before')

  // ── What did not move: the brand weeks, and what a claim is for ──────────
  check(after.weeks, before.weeks, "every brand week the app shows is as it was — the last days' week is nobody's")
  const weekOf = (h, staff) => h.weeks.filter(w => w.staffId === staff).map(w => `${w.week} ${w.venue}`)
  check([weekOf(after, ZACK), weekOf(after, SALLY), weekOf(after, MELVIN)],
    [[`${FIRST} PENANG`, `${LAST} PENANG`], [`${LAST} PENANG`], [`${LAST} PENANG`]], '… SALLY and MELVIN at Penang on its last weekend, as a claim reads it')
  check(plain(await one(`SELECT member_arena_booth_history_for_staff($1, $2, false)`, [FAIR, SCHEME])), before, 'asked for the fairs unsplit: to the last field what it answered before')
  const claimsAfter = await claims()
  check(claimsAfter, claimsBefore, "every claim's booth and days are as they were")
  check([claimsAfter[`MELVIN ${LAST}`].end, claimsAfter[`MELVIN ${AFTER}`], claimsAfter[`ZACK ${AFTER}`]], [day(-11), null, null],
    "the last days are claimed with the last weekend, and make no week of their own to claim for")
  check(await grids(), gridsBefore, "HR's Brand weeks is as it was")

  // ── What the app asks: the kept copy ─────────────────────────────────────
  const kept = async () => one(`SELECT arena_booths_kept($1, $2)`, [FAIR, SCHEME])
  check(plain(await kept()), after, 'the kept booths are the new boards')
  await q(`UPDATE kept_answers SET answer = answer || '{"mark": true}'`)
  check((await kept()).mark, true, 'and are kept')
  check((await q(`SELECT sources FROM kept_answers`))[0].sources, ['comm_agent_aliases', 'comm_hierarchy', 'comm_organisers', 'comm_venue_events', 'comm_venues',
    'erp_booth_staff', 'erp_booths', 'hr_staff_costs', 'sales_import_batches', 'sales_orders', 'titles'], 'made of the same tables, both functions of the name read')
  await bill(ZACK, PENANG, -12, 400)
  check(people(at(await kept(), 'PENANG', AFTER)), 'ETHAN 7000, MELVIN 900 auto, SALLY 2300 auto, SHU HUI 800 no points, ZACK 5400', 'a bill more is seen at the next read')

  // ── The last days while they run ─────────────────────────────────────────
  // The booth's end moved to the Thursday of the week in hand: its last weekend (the Sunday just gone) is ranked at once;
  // its last days once they are over, which depends on the weekday this runs on.
  await q(`UPDATE comm_venue_events SET end_date = $1 WHERE id = $2`, [day(3), PENANG.id])
  await q(`UPDATE erp_booths SET end_date = $1 WHERE erp_project_id = 2289`, [day(3)])
  await bill(ZACK, PENANG, -2, 8000)
  await bill(ZACK, PENANG, 0, 1700)
  const today = await one(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::text`)
  const running = await historyOf()
  check([at(running, 'PENANG', day(-3)).start, at(running, 'PENANG', day(-3)).end, people(at(running, 'PENANG', day(-3)))], [day(-7), day(-1), 'ZACK 8000'], 'a weekend is ranked once its Sunday is over, the booth still open')
  check(at(running, 'PENANG', day(4))?.end, today >= day(3) ? day(3) : undefined, 'its last days from the day it closes')

  // ── Whose it is ──────────────────────────────────────────────────────────
  const may = role => one(`SELECT has_function_privilege($1, 'public.member_arena_booth_history_for_staff(uuid, uuid, boolean)', 'EXECUTE')`, [role])
  check([await may('anon'), await may('authenticated'), await may('service_role')], [false, false, true], 'nobody signed in calls it')

  // ── Production changed since: nothing is touched ─────────────────────────
  const claimReader = await one(`SELECT pg_get_functiondef('public.member_claim_brand_week(uuid, uuid, date)'::regprocedure)`)
  await db.exec(`CREATE OR REPLACE FUNCTION public.member_claim_brand_week(p_staff uuid, p_sub uuid, p_week date)
    RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ BEGIN RETURN NULL; END $f$`)
  await assert.rejects(() => db.exec(migration), /member_claim_brand_week\(uuid, uuid, date\) is md5 [0-9a-f]{32}, not the body this migration was written from/, 'a changed body is refused')
  await db.exec('ROLLBACK')
  checks++
  await db.exec(claimReader)

  // ── 20270108130000, on top: two events in one week ───────────────────────
  // The booth closed on its Thursday again, as it was.
  await q(`UPDATE comm_venue_events SET end_date = $1 WHERE id = $2`, [day(-11), PENANG.id])
  await q(`UPDATE erp_booths SET end_date = $1 WHERE erp_project_id = 2289`, [day(-11)])
  await q(`DELETE FROM sales_orders WHERE staff_id = $1 AND amount IN (400, 8000, 1700)`, [ZACK])
  check(await historyOf(), after, 'the world is as it stood after the first migration')
  const SOUTHKEY = await fair(57, 'SOUTHKEY', 302, 'AKEMI', -18, -15, [SHELDON, LOUIS, WEI_PIN])
  // A Saturday to the next Friday: seven days, and a Friday in each of two weeks.
  const KAJANG = await fair(58, 'KAJANG', 64, 'AKEMI', -16, -10, [RACHAEL], 'solo')
  for (const staff of [SHELDON, LOUIS, WEI_PIN, KAR_JIUN]) await q(`INSERT INTO erp_booth_staff VALUES (2289, $1, $2)`, [`sp-${NAMES[staff]}`, NAMES[staff]])
  // SHELDON: Penang on the Monday, two bills; Southkey on the Saturday, one — the ERP's booth of that weekend is Penang.
  await bill(SHELDON, PENANG, -21, 500)
  await bill(SHELDON, PENANG, -21, 600)
  await bill(SHELDON, SOUTHKEY, -16, 9000)
  // LOUIS: Penang on the Tuesday, one; Southkey that weekend, two.
  await bill(LOUIS, PENANG, -20, 700)
  await bill(LOUIS, SOUTHKEY, -16, 300)
  await bill(LOUIS, SOUTHKEY, -15, 400)
  // CHEA HUAN, whom the ERP lists nowhere: a bill at Penang on a weekday is no event.
  await bill(CHEA_HUAN, PENANG, -20, 1500)
  await bill(CHEA_HUAN, SOUTHKEY, -16, 1000)
  await bill(CHEA_HUAN, SOUTHKEY, -15, 2000)
  // WEI PIN, listed at both, sold at both on the Saturday: two booths on one weekend, and one scores.
  await bill(WEI_PIN, PENANG, -20, 900)
  await bill(WEI_PIN, PENANG, -16, 800)
  await bill(WEI_PIN, SOUTHKEY, -16, 5000)
  // KAR JIUN: Penang's last Monday, then Mid Valley, where the ERP does not list them but two bills place them.
  await bill(KAR_JIUN, PENANG, -14, 350)
  await bill(KAR_JIUN, MID_VALLEY, -9, 100)
  await bill(KAR_JIUN, MID_VALLEY, -8, 200)
  await bill(RACHAEL, KAJANG, -16, 600)
  await bill(RACHAEL, KAJANG, -10, 700)
  // SHELDON again, in the booth's first week: two bills on its Thursday, one at Borneo that weekend. Its last days are two
  // weeks off, so the ERP's booth of that weekend stands as it is: Penang, by the most bills.
  const BORNEO = await fair(59, 'BORNEO', 303, 'AKEMI', -24, -22, [SHELDON])
  await bill(SHELDON, PENANG, -25, 210)
  await bill(SHELDON, PENANG, -25, 220)
  await bill(SHELDON, BORNEO, -23, 4000)
  // PEI FEN: a fair of thirteen days that closed on a month's last day, a Monday to a Thursday — its week's Friday is the next month's.
  const [closed, friday] = Object.values((await q(`SELECT d::text, (date_trunc('week', d::timestamp)::date + 4)::text AS friday
    FROM (SELECT (date_trunc('month', $1::date) - make_interval(months => m) - interval '1 day')::date AS d FROM generate_series(0, 11) m) x WHERE extract(isodow FROM d) <= 4 ORDER BY d DESC LIMIT 1`, [day(-4)]))[0])
  const back = d => Math.round((Date.parse(d) - Date.parse(monday)) / 86_400_000)
  const TURN = await fair(60, 'TURN', 65, 'AKEMI', back(closed) - 12, back(closed), [PEI_FEN], 'solo')
  await bill(PEI_FEN, TURN, back(closed) - 9, 1100)
  await bill(PEI_FEN, TURN, back(closed), 1200)
  check([friday > closed, friday.slice(0, 7) > closed.slice(0, 7)], [true, true], 'its last days are before a Friday of the next month')

  const scoredBy = h => [...new Set(h.events.flatMap(e => e.people.filter(p => p.scoring).map(p => `${p.name} ${e.week}`)))]
    .filter(k => h.events.filter(e => k.endsWith(e.week) && e.people.some(p => p.scoring && k === `${p.name} ${e.week}`)).length > 1).sort()
  const unsplit = async () => plain(await one(`SELECT member_arena_booth_history_for_staff($1, $2, false)`, [FAIR, SCHEME]))
  const one1 = await historyOf(), unsplit1 = await unsplit(), claims1 = await claims(), grids1 = await grids()
  check([people(at(one1, 'PENANG', LAST)), people(at(one1, 'SOUTHKEY', LAST)), people(at(one1, 'PENANG', AFTER)), people(at(one1, 'MID VALLEY', AFTER))], [
    'CHEA HUAN 1500 no points auto, LOUIS 700 no points, SHELDON 1100, SHU HUI 1500, WEI PIN 1700, ZACK 9000',
    'CHEA HUAN 3000 auto, LOUIS 700, SHELDON 9000 no points, WEI PIN 5000 no points',
    'ETHAN 7000, KAR JIUN 350 no points, MELVIN 900 auto, SALLY 2300 auto, SHU HUI 800 no points, ZACK 5000',
    'KAR JIUN 300 auto, SHU HUI 600',
  ], "one a week: SHELDON's Southkey, LOUIS's Penang, and SHU HUI's and KAR JIUN's last Monday have no points")
  check([people(at(one1, 'PENANG', FIRST)), people(at(one1, 'BORNEO', FIRST))], ['SHELDON 430, ZACK 1000', 'SHELDON 4000 no points'], '… nor has his weekend at Borneo')
  check(scoredBy(one1), [], '… and nobody has two')
  check(one1.events.filter(e => e.venue === 'KAJANG').map(days), [2, 5], 'a fair of seven days with a Friday in each of two weeks was two boards')

  const second = await read('20270108130000_arena_two_events_a_week.sql')
  await db.exec(second)
  await db.exec(second)
  checks++
  const SPLIT = 'public.member_arena_booth_history_for_staff(uuid, uuid, boolean)'
  check(second.includes(await md5Of(SPLIT)) && (await md5Of(SPLIT)) !== MAKES.find(([sig]) => sig === SPLIT)[1], true, 'the one function, and it is what the migration says it makes')
  const two = await historyOf()
  check([people(at(two, 'PENANG', LAST)), people(at(two, 'SOUTHKEY', LAST)), people(at(two, 'PENANG', AFTER)), people(at(two, 'MID VALLEY', AFTER))], [
    'CHEA HUAN 1500 no points auto, LOUIS 700, SHELDON 1100, SHU HUI 1500, WEI PIN 1700, ZACK 9000',
    'CHEA HUAN 3000 auto, LOUIS 700, SHELDON 9000, WEI PIN 5000 no points',
    'ETHAN 7000, KAR JIUN 350, MELVIN 900 auto, SALLY 2300 auto, SHU HUI 800, ZACK 5000',
    'KAR JIUN 300 auto, SHU HUI 600',
  ], 'the days and the weekend both score — for whoever the ERP lists at both, and sold on the days alone at the long one')
  check([people(at(two, 'PENANG', FIRST)), people(at(two, 'BORNEO', FIRST))], ['SHELDON 430, ZACK 1000', 'SHELDON 4000'], '… in a week the long fair goes on after, too')
  check(scoredBy(two), [`KAR JIUN ${AFTER}`, `LOUIS ${LAST}`, `SHELDON ${FIRST}`, `SHELDON ${LAST}`, `SHU HUI ${AFTER}`].sort(), 'two events in one week, for four people; nobody has three')
  check(two.events.filter(e => e.venue === 'KAJANG').map(e => [e.start, e.end, e.week, people(e)]), [[day(-16), day(-10), LAST, 'RACHAEL 1300']], 'seven days are one fair, whatever they start on')
  // Last days are in the month they stand in; a weekend in its Friday's.
  check(two.events.filter(e => ['PENANG', 'KULAI', 'TURN'].includes(e.venue) && e.periodMonth !== (e.week > e.end ? e.start : e.week).slice(0, 7)), [], "a board's month: its Friday's, or its own first day's when it has no Friday")
  check([at(one1, 'TURN', friday).periodMonth, at(two, 'TURN', friday).periodMonth], [friday.slice(0, 7), closed.slice(0, 7)], "a month's last days are that month's")
  // Nothing else of any board: its days, its week, who is on it and what they sold.
  const bare = h => h.events.filter(e => e.venue !== 'KAJANG').map(({ periodMonth, ...e }) => ({ ...e, people: e.people.map(({ scoring, ...p }) => p) }))
  check(bare(two), bare(one1), 'every other board to the last field but who scores')
  check([sold(two), two.offWeekOrders], [Number(await one(`SELECT sum(amount) FROM sales_orders`)), 2], "every bill once; without points, CHEA HUAN's at Penang and WEI PIN's at Southkey")
  check(await unsplit(), unsplit1, 'asked unsplit, it answers what it answered')
  check([two.weeks, await claims(), await grids()], [one1.weeks, claims1, grids1], 'no brand week, no claim and nothing of HR\'s grid moved')
  check(plain(await kept()), two, 'the kept booths follow')
  check([await may('anon'), await may('authenticated'), await may('service_role')], [false, false, true], 'and nobody signed in calls it, still')

  // A booth the ERP cancelled, or one that was not open that week, is no work there.
  await q(`UPDATE erp_booths SET status = 'cancelled' WHERE erp_project_id = 2289`)
  check(people(at(await historyOf(), 'PENANG', AFTER)).includes('SHU HUI 800 no points'), true, 'a cancelled booth lists nobody')
  await q(`UPDATE erp_booths SET status = 'confirmed', end_date = $1 WHERE erp_project_id = 2289`, [day(-15)])
  check(people(at(await historyOf(), 'PENANG', AFTER)).includes('SHU HUI 800 no points'), true, 'nor one that had closed')
  await q(`UPDATE erp_booths SET end_date = $1 WHERE erp_project_id = 2289`, [day(-11)])
  check(await historyOf(), two, 'as it was')

  await db.exec((await one(`SELECT pg_get_functiondef('${SPLIT}'::regprocedure)`)).replace('v_today date:=', 'v_today  date:='))
  await assert.rejects(() => db.exec(second), /member_arena_booth_history_for_staff is md5 [0-9a-f]{32}, not the body this migration was written from/, 'a changed body is refused')
  await db.exec('ROLLBACK')
  checks++

  console.log(`PASS: ${checks} checks of the Arena's boards, a week each, and two events in one. Production's bodies (md5-checked) + the real migrations 20270103040000, 20270108110000 and 20270108130000 (the last two twice); synthetic surroundings in the weeks before the office's today. No live database connection.`)
} finally {
  await db.close()
}
