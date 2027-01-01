// Local PostgreSQL regression for 20270103040000 — the Arena's booths are worked out when something they are made of changed,
// not for every reader (2027-01-02, PR 7b of the database's lightening).
//
// Production's bodies, out of the migrations that made them and md5-checked: the brand weeks, the booths, and the three
// functions that read them. The migration then runs VERBATIM, twice. member_order_facts is a stand-in (each bill whole, its
// deposit cleared) and so is who may read (test.me: a member's staff id, or 'principal'). Under test: the brand weeks answer
// what they answered; the copy is handed over while nothing changed and never after anything did, table by table; who may read
// is asked every time, the copy there or not, and each reader gets their own brand weeks alone; an AI's read-only question is
// answered. That a copy was handed over is told by a mark put on it. No live I/O.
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
const refused = async (ask, words, what) => {
  await assert.rejects(ask, words, what)
  checks++
}

/** One function as a migration made it, held to the md5 production answers. */
async function production(file, name, md5) {
  const [whole, , body] = (await read(file)).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([^$]*?\\bAS (\\$\\w*\\$)([\\s\\S]*?)\\1;`))
  check(createHash('md5').update(body).digest('hex'), md5, `${name} is the body production runs`)
  return whole
}

const FAIR = id(1), DC = id(3)
const SCHEME = id(2), DC_SCHEME = id(4)
const TITLE = id(20)
const ETHAN = id(31), SHELDON = id(32), ANTHONY = id(33)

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
      start_date date NOT NULL, end_date date NOT NULL, status text NOT NULL DEFAULT 'confirmed');
    CREATE TABLE erp_booth_staff(erp_project_id bigint NOT NULL, erp_salesperson_id text);
    CREATE TABLE comm_agent_aliases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid NOT NULL, erp_salesperson_id text);
    CREATE TABLE titles(id uuid PRIMARY KEY, name text, is_department_head boolean NOT NULL DEFAULT false);
    CREATE TABLE hr_staff_costs(id uuid PRIMARY KEY, employee_name text NOT NULL, status text NOT NULL DEFAULT 'active', title_id uuid);
    CREATE TABLE comm_hierarchy(staff_id uuid NOT NULL, scheme_id uuid NOT NULL, title_id uuid,
      effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE elsewhere(id integer PRIMARY KEY, amount numeric NOT NULL DEFAULT 0);

    CREATE FUNCTION organiser_key(p_name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(upper(btrim(p_name)), '') $$;
    CREATE FUNCTION erp_sync_brand_code(text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(upper(btrim($1)), '') $$;
    CREATE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ SELECT o.id, o.staff_id, true, o.amount FROM sales_orders o WHERE NOT o.cancelled $$;

    -- Who is asking, and who may: production's own four, by name.
    CREATE FUNCTION test_member() RETURNS uuid LANGUAGE plpgsql STABLE AS $$
    BEGIN
      IF coalesce(current_setting('test.me', true), '') IN ('', 'principal') THEN
        RAISE EXCEPTION 'Member account access is not enabled' USING ERRCODE = '42501';
      END IF;
      RETURN current_setting('test.me')::uuid;
    END $$;
    CREATE FUNCTION member_staff_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT test_member() $$;
    CREATE FUNCTION member_arena_scheme(p_sub_department uuid) RETURNS uuid LANGUAGE plpgsql STABLE AS $$
    DECLARE v_scheme uuid;
    BEGIN
      SELECT h.scheme_id INTO v_scheme FROM comm_hierarchy h
       WHERE h.staff_id = test_member() AND h.scheme_id = CASE p_sub_department WHEN '${FAIR}' THEN '${SCHEME}'::uuid WHEN '${DC}' THEN '${DC_SCHEME}'::uuid END;
      IF v_scheme IS NULL THEN RAISE EXCEPTION 'This department is not available to your account' USING ERRCODE = '42501'; END IF;
      RETURN v_scheme;
    END $$;
    CREATE FUNCTION member_principal_department_scheme(p_sub_department uuid) RETURNS uuid LANGUAGE plpgsql STABLE AS $$
    BEGIN
      IF current_setting('test.me', true) IS DISTINCT FROM 'principal' THEN
        RAISE EXCEPTION 'An active Principal account is required' USING ERRCODE = '42501';
      END IF;
      RETURN CASE p_sub_department WHEN '${FAIR}' THEN '${SCHEME}'::uuid WHEN '${DC}' THEN '${DC_SCHEME}'::uuid END;
    END $$;
    CREATE FUNCTION member_principal_context(p_staff uuid, p_sub_department uuid) RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT member_principal_department_scheme(p_sub_department) $$;
  `)
  await db.exec('SET check_function_bodies = off')
  for (const [file, name, md5] of [
    ['20261114060000_booth_every_weekend.sql', 'member_erp_brand_weeks', '1e03815e94580339bbcea0ce43aa01ff'],
    ['20261114110000_arena_booth_every_weekend.sql', 'member_arena_booth_history_for_staff', '1b0a242f00643f9974e6ce3344160422'],
    ['20261012150000_brand_weeks_from_the_erp.sql', 'member_arena_booth_history', 'bacfa1e4067589b0deb565115456eed7'],
    ['20261012150000_brand_weeks_from_the_erp.sql', 'member_principal_arena_booth_history', '719814434c0e445557373754387f2fcd'],
    ['20261026014700_revenue_app_whole_sub_department.sql', 'member_principal_department_booth_history', '51c333c40bba26062224631d621e6d24'],
  ]) await db.exec(await production(file, name, md5))
  await db.exec(`
    CREATE FUNCTION public.member_arena_week_closes_on(p_week date) RETURNS date LANGUAGE sql STABLE AS $$ SELECT p_week + 9 $$;
    SET check_function_bodies = on;
  `)

  // ── The world, around the office's today ─────────────────────────────────
  const monday = await one(`SELECT (date_trunc('week', ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::timestamp)::date)::text`)
  const day = n => new Date(Date.parse(`${monday}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  await q(`INSERT INTO titles VALUES ($1, 'Revenue Specialist', false)`, [TITLE])
  for (const [staff, name, sp] of [[ETHAN, 'ETHAN', 'sp-1'], [SHELDON, 'SHELDON', 'sp-2'], [ANTHONY, 'ANTHONY', 'sp-3']]) {
    await q(`INSERT INTO hr_staff_costs(id, employee_name, title_id) VALUES ($1, $2, $3)`, [staff, name, TITLE])
    await q(`INSERT INTO comm_agent_aliases(staff_id, erp_salesperson_id) VALUES ($1, $2)`, [staff, sp])
    await q(`INSERT INTO comm_hierarchy(staff_id, scheme_id, title_id) VALUES ($1, $2, $3)`, [staff, SCHEME, TITLE])
  }
  await q(`INSERT INTO elsewhere VALUES (1, 10)`)
  await q(`INSERT INTO comm_organisers VALUES ($1, 'BIGHOME')`, [id(40)])
  for (const [batch, sub] of [[id(12), FAIR], [id(13), DC]]) await q(`INSERT INTO sales_import_batches VALUES ($1, $2, $3)`, [batch, sub, `${day(-10).slice(0, 7)}-01`])
  // Two fairs the weekend before last. ETHAN is listed at both, MID VALLEY's booth (the lower number, and opening a day
  // earlier) and PISA's, where he wrote more bills: PISA is his brand week, by the count alone. And one last weekend.
  const fairs = { mid: [id(51), 'MID VALLEY', 101, -11, -8, 'AKEMI', ['sp-1', 'sp-2']], pisa: [id(52), 'PISA', 102, -10, -8, 'ZANOTTI', ['sp-1', 'sp-3']], late: [id(53), 'KLCC', 103, -3, -1, 'AKEMI', ['sp-1', 'sp-2']] }
  for (const [fair, venue, project, from, to, brand, who] of Object.values(fairs)) {
    await q(`INSERT INTO comm_venues VALUES ($1, $1, NULL)`, [venue])
    await q(`INSERT INTO comm_venue_events(id, venue_key, period_month, organiser_id, start_date, end_date, erp_project_ids) VALUES ($1, $2, $3, $4, $5, $6, ARRAY[$7::integer])`,
      [fair, venue, `${day(from).slice(0, 7)}-01`, id(40), day(from), day(to), project])
    await q(`INSERT INTO erp_booths(erp_project_id, brand_code, venue, venue_key, organizer, start_date, end_date) VALUES ($1, $2, $3, $3, 'BIGHOME', $4, $5)`, [project, brand, venue, day(from), day(to)])
    for (const sp of who) await q(`INSERT INTO erp_booth_staff VALUES ($1, $2)`, [project, sp])
  }
  let n = 0
  const bill = async (staff, [fair, , , from, , brand], amount, batch = id(12)) => one(
    `INSERT INTO sales_orders(batch_id, period_month, order_no, order_date, staff_id, brand_code, amount, fair_event_id, fair_source, raw)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'erp', $9) RETURNING id`,
    [batch, `${day(from).slice(0, 7)}-01`, `B${++n}`, day(from + 1), staff, brand, amount, fair, JSON.stringify({ fair: { brand, status: 'confirmed', fairDate: day(from + 1) } })])
  await bill(ETHAN, fairs.mid, 9000)
  await bill(ETHAN, fairs.pisa, 1000)
  await bill(ETHAN, fairs.pisa, 1200)
  await bill(SHELDON, fairs.mid, 3000)
  await bill(ANTHONY, fairs.pisa, 700)
  const late = await bill(ETHAN, fairs.late, 2500)

  // ── Before, and the migration: verbatim, twice ───────────────────────────
  const weeks = async () => q(`SELECT s.sub, w.* FROM (VALUES ($1::uuid), ($2::uuid)) s(sub) CROSS JOIN LATERAL member_erp_brand_weeks(s.sub) w ORDER BY s.sub, w.staff_id, w.week`, [FAIR, DC])
  const before = await weeks()
  const at = (rows, staff) => rows.filter(r => r.sub === FAIR && r.staff_id === staff).map(r => `${r.brand} ${r.booths}`)
  check(at(before, ETHAN), ['ZANOTTI 2', 'AKEMI 1'], 'ETHAN, listed at two booths: the one he wrote the most bills at, not the first')
  const MIGRATION = await read('20270103040000_arena_booths_kept.sql')
  await db.exec(MIGRATION)
  await db.exec(MIGRATION)
  checks++
  const WEEKS = 'public.member_erp_brand_weeks(uuid, uuid)'
  check(await one(`SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure($1)`, [WEEKS]), '4d70932247cb990ffd6316c02c9777c6', 'what stands is what was tested on production')
  check(await weeks(), before, 'every brand week is as it was, in every sub-department')

  // ── The copy ─────────────────────────────────────────────────────────────
  const as = who => q(`SELECT set_config('test.me', $1, false)`, [who])
  const plain = ({ asOf, mark, ...rest }) => rest
  const own = (sub = FAIR) => one(`SELECT member_arena_booths($1)`, [sub])
  const fresh = (sub = FAIR, scheme = SCHEME) => one(`SELECT member_arena_booth_history_for_staff($1, $2)`, [sub, scheme])
  const kept = async (sub = FAIR, scheme = SCHEME) => (await q(`SELECT stamp, sources, answer, kept_at FROM kept_answers WHERE name = 'arena_booths' AND key = $1`, [`${sub}|${scheme}`]))[0]
  /** A mark on every copy there is: an answer that carries it was handed over, one without was worked out. */
  const mark = () => q(`UPDATE kept_answers SET answer = answer || '{"mark": true}'`)
  const handedOver = async (ask = own) => (await ask()).mark === true
  await as(ETHAN)
  check(await kept(), undefined, 'nothing is kept before somebody asks')
  const first = await own()
  check(first.mark, undefined, 'the first is worked out')
  check({ ...plain(first), weeks: 0 }, { ...plain(await fresh()), weeks: 0 }, 'and is what the booths are')
  check(first.events.length, 3, 'three booths of fairs that are over')
  check((await kept()).sources, ['comm_agent_aliases', 'comm_hierarchy', 'comm_organisers', 'comm_venue_events', 'comm_venues', 'erp_booth_staff',
    'erp_booths', 'hr_staff_costs', 'sales_import_batches', 'sales_orders', 'titles'], 'every table they are made of, and no other, read out of the functions')
  await mark()
  const second = await own()
  check([second.mark, plain(second)], [true, plain(first)], 'the next is handed the copy')
  check(second.asOf !== first.asOf, true, "as of now: nothing has changed since it was made")
  check(await handedOver(), true, 'and so is the next after that')

  // Table by table: any row of any of them written again, and the copy is not handed over.
  for (const table of (await kept()).sources) {
    const column = await one(`SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum = 1`, [table])
    await q(`UPDATE ${table} SET ${column} = ${column} WHERE ctid = (SELECT ctid FROM ${table} LIMIT 1)`)
    check([await handedOver(), plain(await own())], [false, plain(first)], `${table}: written, so worked out again`)
    await mark()
    check(await handedOver(), true, `${table}: and kept again`)
  }
  // A bill in, changed, out: the booths follow at the next read.
  const top = booths => booths.events.find(e => e.venue === 'KLCC').people.map(p => `${p.name} ${Number(p.sales)}`)
  const more = await bill(SHELDON, fairs.late, 4000)
  check(top(await own()), ['ETHAN 2500', 'SHELDON 4000'], 'a bill in')
  await q(`UPDATE sales_orders SET amount = 100 WHERE id = $1`, [late])
  check(top(await own()), ['ETHAN 100', 'SHELDON 4000'], 'a bill changed')
  await q(`DELETE FROM sales_orders WHERE id = $1`, [more])
  check(top(await own()), ['ETHAN 100'], 'a bill out')
  await q(`UPDATE sales_orders SET amount = 2500 WHERE id = $1`, [late])
  check(plain(await own()), plain(first), 'and as it was')

  // The office's day, and nothing else of the clock.
  await mark()
  await q(`UPDATE kept_answers SET stamp = $1 || substr(stamp, 11)`, [day(-400)])
  check(await handedOver(), false, "yesterday's is not today's: a weekend is ranked once it is over")

  // A function of ours changed: worked out again, and the table it reads now is followed.
  await mark()
  await db.exec(`CREATE OR REPLACE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ SELECT o.id, o.staff_id, true, o.amount + (SELECT e.amount FROM elsewhere e) FROM sales_orders o WHERE NOT o.cancelled $$`)
  check([await handedOver(), top(await own())], [false, ['ETHAN 2510']], 'a changed function is asked again')
  check((await kept()).sources.includes('elsewhere'), true, 'what it reads now is among what the copy is made of')
  await q(`UPDATE elsewhere SET amount = 20`)
  check(top(await own()), ['ETHAN 2520'], '… and a change there is seen')

  // Each sub-department its own copy.
  await q(`INSERT INTO comm_hierarchy(staff_id, scheme_id, title_id) VALUES ($1, $2, $3)`, [ETHAN, DC_SCHEME, TITLE])
  const dc = await own(DC)
  check(plain({ ...dc, weeks: 0 }), plain({ ...(await fresh(DC, DC_SCHEME)), weeks: 0 }), "DC's are DC's")
  check([(await q(`SELECT key FROM kept_answers ORDER BY key`)).length, dc.events.every(e => e.people.every(p => p.name === 'ETHAN'))], [2, true], 'kept beside Fair’s')

  // ── Who may ──────────────────────────────────────────────────────────────
  const names = booths => [...new Set(booths.weeks.map(w => w.staffId))]
  const person = staff => one(`SELECT member_arena_booths($1, $2)`, [FAIR, staff])
  const whole = () => one(`SELECT member_arena_booths($1, p_whole => true)`, [FAIR])
  await own(); await mark()
  for (const me of [ETHAN, SHELDON, ANTHONY]) {
    await as(me)
    const mine = await own()
    check([mine.mark, names(mine), plain(mine)], [true, [me], plain(await one(`SELECT member_arena_booth_history($1)`, [FAIR]))],
      "the copy with one's own brand weeks and nobody else's, as the function before it answers")
  }
  await refused(() => person(ETHAN), /An active Principal account is required/, "a member asks for nobody else's")
  await refused(whole, /An active Principal account is required/, 'nor for the whole')
  await as('principal')
  check([(await person(SHELDON)).mark, plain(await person(SHELDON))], [true, plain(await one(`SELECT member_principal_arena_booth_history($1, $2)`, [SHELDON, FAIR]))],
    "the Principal viewing SHELDON: SHELDON's")
  check([(await whole()).mark, plain(await whole())], [true, plain(await one(`SELECT member_principal_department_booth_history($1)`, [FAIR]))],
    "the whole sub-department: nobody's brand weeks")
  await refused(own, /Member account access is not enabled/, 'the Principal has none of their own')
  // The right taken away: refused at the very next read, the copy standing there.
  await as(SHELDON)
  check(await handedOver(), true, 'SHELDON reads it')
  await q(`DELETE FROM comm_hierarchy WHERE staff_id = $1`, [SHELDON])
  await refused(own, /This department is not available to your account/, 'and no more once the seat is gone')
  await as('')
  await refused(own, /Member account access is not enabled/, 'nobody signed in reads nothing')
  await as(ETHAN)

  // ── A reader who may write nothing ───────────────────────────────────────
  const reading = async () => {
    await db.exec('BEGIN READ ONLY')
    try { return await own() } finally { await db.exec('COMMIT') }
  }
  await own(); await mark()
  check(await handedOver(reading), true, "an AI's question is handed the copy")
  const stood = (await kept()).kept_at
  await q(`UPDATE elsewhere SET amount = 30`)
  const told = await reading()
  check([told.mark, top(told)], [undefined, ['ETHAN 2530']], 'and the booths as they stand when it is old')
  check([(await kept()).kept_at, await handedOver()], [stood, false], 'keeping nothing of it')

  // ── What may not be kept is not ──────────────────────────────────────────
  const readBy = name => one(`SELECT tables_read_by($1)`, [name])
  await db.exec(`
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
    CREATE VIEW a_view AS SELECT * FROM elsewhere;
    CREATE FUNCTION reads_one() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT count(*) FROM titles -- not comm_venues' $$;
    CREATE FUNCTION reads_two() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT (SELECT count(*) FROM Elsewhere) + reads_one() $$;
    CREATE FUNCTION asks_who() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT count(*) FROM titles WHERE id = auth.uid() $$;
    CREATE FUNCTION asks_below() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT asks_who() FROM elsewhere $$;
    CREATE FUNCTION reads_a_view() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT count(*) FROM a_view, titles $$;
    CREATE FUNCTION as_it_runs() RETURNS bigint LANGUAGE plpgsql STABLE AS $$ DECLARE v bigint; BEGIN EXECUTE 'SELECT count(*) FROM ' || 'titles' INTO v; RETURN v; END $$;
  `)
  check(await readBy('reads_two'), ['comm_venues', 'elsewhere', 'titles'], "its own tables and those of the functions it calls; a comment's word too, which costs nothing but time")
  check([await readBy('asks_who'), await readBy('asks_below'), await readBy('reads_a_view'), await readBy('as_it_runs')], [null, null, null, null],
    'an answer that turns on who asks, a view, or SQL made as it runs: never to be kept')
  await db.exec(`CREATE OR REPLACE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ SELECT o.id, o.staff_id, true, o.amount FROM sales_orders o WHERE NOT o.cancelled AND auth.uid() IS NULL $$`)
  const row = await kept()
  check([top(await own()), top(await own()), (await kept()).kept_at], [['ETHAN 2500'], ['ETHAN 2500'], row.kept_at], 'the booths asking who is calling: worked out every time, kept never')
  // A table a copy was made of, gone: no error, worked out again.
  await db.exec(`CREATE TABLE leaving(id integer); CREATE OR REPLACE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ -- as before leaving was made
         SELECT o.id, o.staff_id, true, o.amount FROM sales_orders o WHERE NOT o.cancelled $$`)
  await own(); await mark()
  check([(await kept()).sources.includes('leaving'), await handedOver()], [true, true], 'a copy made of a table')
  await db.exec('DROP TABLE leaving')
  check([await handedOver(), (await kept()).sources.includes('leaving')], [false, false], 'that is there no more')

  // A bill that comes in while the booths are being worked out: they are without it, and the copy is old at once.
  await db.exec(`
    CREATE FUNCTION a_bill_meanwhile() RETURNS boolean LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO sales_orders SELECT (jsonb_populate_record(o, '{"id": "${id(60)}", "order_no": "MEANWHILE"}')).* FROM sales_orders o
       WHERE o.id = '${late}' AND NOT EXISTS (SELECT 1 FROM sales_orders x WHERE x.id = '${id(60)}');
      RETURN true;
    END $$;
    CREATE OR REPLACE FUNCTION member_order_facts(p_scheme uuid, p_from date, p_until date)
    RETURNS TABLE(order_id uuid, staff_id uuid, cleared boolean, revenue numeric) LANGUAGE sql STABLE AS
      $$ SELECT o.id, o.staff_id, true, o.amount FROM sales_orders o WHERE NOT o.cancelled AND (SELECT a_bill_meanwhile()) $$`)
  check([top(await own()), top(await own())], [['ETHAN 2500'], ['ETHAN 5000']], 'what changed while the copy was made is never missed after it')

  // ── Whose it is ──────────────────────────────────────────────────────────
  const may = (role, fn) => one(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, fn])
  const INSIDE = ['public.tables_read_by(name)', 'public.tables_stamp(text[])', 'public.arena_booths_kept(uuid, uuid)']
  for (const role of ['anon', 'authenticated']) {
    for (const fn of INSIDE) check(await may(role, fn), false, `${role} does not call ${fn}`)
    check(await one(`SELECT has_table_privilege($1, 'public.kept_answers', 'SELECT, INSERT, UPDATE, DELETE')`, [role]), false, `${role} has nothing of the copies`)
  }
  const ASKED = 'public.member_arena_booths(uuid, uuid, boolean)'
  check([await may('anon', ASKED), await may('authenticated', ASKED)], [false, true], 'the app’s question is for whoever is signed in')
  check(await one(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.kept_answers'::regclass`), true, 'row level security is on, and no policy opens it')

  // ── Production changed since: nothing is touched ─────────────────────────
  await db.exec(`CREATE OR REPLACE FUNCTION public.member_erp_brand_weeks(p_sub_department uuid, p_staff uuid DEFAULT NULL::uuid)
    RETURNS TABLE(staff_id uuid, week date, erp_project_id bigint, fair_id uuid, brand text, venue text, venue_key text, organizer text, start_date date, end_date date, booths integer)
    LANGUAGE sql STABLE SET search_path TO 'public' AS $f$ SELECT NULL::uuid, NULL::date, NULL::bigint, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text, NULL::date, NULL::date, 0 $f$`)
  await refused(() => db.exec(MIGRATION), /member_erp_brand_weeks is not the body this migration was written for/, 'another body is refused')

  console.log(`PASS: ${checks} checks of the Arena's booths, kept. Production's bodies (md5-checked) + the real migration 20270103040000 (twice); synthetic surroundings around the office's today. No live database connection.`)
} finally {
  await db.close()
}
