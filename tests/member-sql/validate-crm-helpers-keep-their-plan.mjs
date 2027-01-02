// Local PostgreSQL regression for 20270103100000 — who somebody is in the CRM, planned once (2027-01-02, PR 9 of the database's
// lightening). Production's four helpers (crm-helpers-production.sql) over production's own functions beneath them, cut from the
// migrations that made them, each md5 held; only has_action() is a stand-in, reading the cells a person was given. Every kind of
// person the four can tell apart — signed in or not, active or not, with a People record or none, each CRM role by title, in IR's chart,
// in DC's, a director, DC's own CRM director, each CRM cell, a sub-department ticked off — is asked the four questions before the
// migration and after it, VERBATIM and twice. Under test: not one answer differs, whether asked straight or by a row policy; who may
// call them stays; a body production has changed since is not overwritten. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const md5 = text => createHash('md5').update(text).digest('hex')

const IR = id(11), DC = id(12), FAIR = id(13)
const ROLES = ['boss', 'hod', 'tl', 'rs', null] // what a title is in the CRM; null = a title the CRM does not know
const NAMES = ['crm_scope', 'crm_me', 'crm_my_role', 'crm_sees_all']

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    CREATE TABLE users(id uuid PRIMARY KEY, is_active boolean NOT NULL DEFAULT true, role text);
    CREATE TABLE hr_staff_costs(id uuid PRIMARY KEY, user_id uuid, title_id uuid, status text NOT NULL DEFAULT 'active');
    CREATE TABLE crm_role_map(title_id uuid PRIMARY KEY, crm_role text);
    CREATE TABLE crm_settings(id boolean PRIMARY KEY DEFAULT true, sub_department_id uuid);
    CREATE TABLE crm_sub_settings(sub_department_id uuid PRIMARY KEY, crm_director uuid);
    CREATE TABLE comm_sub_departments(id uuid PRIMARY KEY, name text, code text, is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE comm_schemes(id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean NOT NULL DEFAULT true);
    CREATE TABLE comm_hierarchy(scheme_id uuid, staff_id uuid, title_id uuid, upline_staff_id uuid, effective_from date NOT NULL DEFAULT '2026-01-01', effective_to date);
    CREATE TABLE comm_sub_department_directors(sub_department_id uuid, staff_id uuid);
    CREATE TABLE user_sub_department_reach(user_id uuid, area text, sub_department_id uuid, granted boolean);
    CREATE TABLE cells(uid uuid, action text, reach integer);
    CREATE INDEX ON cells(uid); CREATE INDEX ON hr_staff_costs(user_id); CREATE INDEX ON comm_hierarchy(staff_id); CREATE INDEX ON user_sub_department_reach(user_id);
    -- What a person was given on the CRM's row of the permission matrix: own 1, dept 2, all 3.
    CREATE FUNCTION has_action(p_fn text, p_action text, p_scope text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
    BEGIN RETURN p_fn = 'crm' AND EXISTS (SELECT 1 FROM cells c WHERE c.uid = auth.uid() AND c.action = p_action AND c.reach >= array_position(ARRAY['own', 'dept', 'all'], p_scope)); END $$;
    INSERT INTO comm_sub_departments(id, name, code, created_at) VALUES ('${IR}', 'IR', NULL, now() - interval '2 days'), ('${DC}', 'DC', 'DC', now()), ('${FAIR}', 'Fair', 'FAIR', now() - interval '3 days');
    INSERT INTO comm_schemes VALUES ('${id(21)}', '${IR}', true), ('${id(22)}', '${DC}', true), ('${id(23)}', '${FAIR}', true);
    ${ROLES.map((r, i) => (r ? `INSERT INTO crm_role_map VALUES ('${id(31 + i)}', '${r}');` : '')).join(' ')}
    INSERT INTO crm_settings VALUES (true, '${IR}');
    INSERT INTO crm_sub_settings VALUES ('${IR}', NULL), ('${DC}', '${id(999)}');
  `)

  // Everything beneath the four, as production runs it.
  const BENEATH = {
    '20261010030000_crm_asks_the_permission': { crm_can: 'a9f9e8ba24af04c0a368a9bcd27a6384' },
    '20261120010000_brands_follow_sub_departments': { crm_brand_sub: 'a1a5eade42095d5451d11b141032a874' },
    '20261016180000_sub_department_reach': { sub_departments_handled: 'b0db2954290e84e3cb7b2e0455a3eb1a', sub_department_reach_in: '64f216a89a08931f06c79c676d47b6d9', my_sub_departments: 'f14534badb9365c54b66937225d130f8' },
    '20261127170000_lines_follow_each_view': { crm_line_sub: '001b38858d36c0450586a0147b189d2f', crm_brand_line: 'f0e2b105abab43ba69e1beebba41c3d0', crm_scope_member_in: '424b80f4e8e7d401af998e4875f9204c',
      crm_role_in: 'a52e9d0d0c6361f1a2308eb07fb6b5e9', crm_role_of: 'ac65cb043219736ac14ec7d0c76d1945' },
  }
  await db.exec('SET check_function_bodies = off')
  for (const [file, functions] of Object.entries(BENEATH)) {
    const made = await read(`../../supabase/migrations/${file}.sql`)
    for (const [name, sum] of Object.entries(functions)) {
      const match = new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)`, 'i').exec(made)
      await db.exec(made.slice(match.index, made.indexOf(match[1], match.index + match[0].length) + match[1].length))
      check(await one('SELECT md5(prosrc) FROM pg_proc WHERE proname = $1', [name]), sum, `${name} is production's body`)
    }
  }
  const production = await read('./crm-helpers-production.sql')
  await db.exec(production)
  const PRODUCTION = { crm_scope: 'f882938dbf2def990cd9c8aa2c2737bf', crm_me: '17733161ca9b4f7435deb398993dcdb5', crm_my_role: 'e42b6509ad2f4f4eadcfa2f654e28ac2', crm_sees_all: 'ccacc179806d24b666b2f38b92d77ed7' }
  const bodies = async () => Object.fromEntries((await q('SELECT proname, prosrc FROM pg_proc WHERE proname = ANY ($1)', [NAMES])).map(r => [r.proname, r.prosrc]))
  const was = await bodies()
  check(Object.fromEntries(Object.entries(was).map(([k, v]) => [k, md5(v)])), PRODUCTION, 'the four are production\'s bodies')
  await db.exec(`REVOKE ALL ON FUNCTION crm_scope(), crm_me(), crm_my_role(), crm_sees_all() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION crm_me(), crm_my_role(), crm_sees_all() TO authenticated, service_role; GRANT EXECUTE ON FUNCTION crm_scope() TO service_role;`)

  // ── Everybody there can be ──
  const people = []
  let n = 1000
  const CELLS = [[], [['view', 1]], [['view', 3]], [['view', 2], ['edit', 3]], [['edit', 3], ['manage', 3]]]
  const PLACES = ['nowhere', 'ir', 'dc', 'both', 'ended', 'directs ir', 'directs dc', "dc's own director", 'fair'] // what they are in the two charts
  for (const kind of ['principal', 'revenue_member']) for (const active of [true, false]) for (const record of ['active', 'resigned', 'none'])
    for (const [t] of ROLES.entries()) for (const place of record === 'none' ? ['nowhere'] : PLACES) for (const [c] of CELLS.entries()) for (const off of c === 1 || c === 2 ? [false, true] : [false])
      people.push({ uid: id(++n), staff: id(n + 500000), kind, active, record, title: id(31 + t), place, cells: CELLS[c], off })
  const rows = { users: [], hr_staff_costs: [], comm_hierarchy: [], comm_sub_department_directors: [], cells: [], user_sub_department_reach: [] }
  for (const p of people) {
    rows.users.push(`('${p.uid}', ${p.active}, ${p.kind ? `'${p.kind}'` : 'NULL'})`)
    for (const [action, reach] of p.cells) rows.cells.push(`('${p.uid}', '${action}', ${reach})`)
    if (p.off) rows.user_sub_department_reach.push(`('${p.uid}', 'crm', '${IR}', false)`, `('${p.uid}', 'crm', '${DC}', false)`)
    if (p.record === 'none') continue
    rows.hr_staff_costs.push(`('${p.staff}', '${p.uid}', '${p.title}', '${p.record}')`)
    const member = (scheme, until = 'NULL') => rows.comm_hierarchy.push(`('${scheme}', '${p.staff}', '${p.title}', NULL, '2026-01-01', ${until})`)
    if (p.place === 'ir' || p.place === 'both') member(id(21))
    if (p.place === 'dc' || p.place === 'both') member(id(22))
    if (p.place === 'fair') member(id(23))
    if (p.place === 'ended') member(id(21), "'2026-06-30'")
    if (p.place === 'directs ir') rows.comm_sub_department_directors.push(`('${IR}', '${p.staff}')`)
    if (p.place === 'directs dc') rows.comm_sub_department_directors.push(`('${DC}', '${p.staff}')`)
  }
  for (const [table, values] of Object.entries(rows)) for (let i = 0; i < values.length; i += 2000) await db.exec(`INSERT INTO ${table} VALUES ${values.slice(i, i + 2000).join(', ')}`)
  // One of them at a time is DC's own CRM director (crm_sub_settings holds one).
  await db.exec(`CREATE FUNCTION test_ask(p_uid uuid, p_dc_director uuid) RETURNS text LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE crm_sub_settings SET crm_director = p_dc_director WHERE sub_department_id = '${DC}' AND crm_director IS DISTINCT FROM p_dc_director;
      PERFORM set_config('test.uid', coalesce(p_uid::text, ''), true);
      RETURN concat_ws(' | ', coalesce(crm_scope()::text, '-'), coalesce(crm_me()::text, '-'), coalesce(crm_my_role(), '-'), coalesce(crm_sees_all()::text, 'NULL'));
    END $$`)
  const asked = [{ uid: null }, { uid: id(7) }, ...people] // nobody signed in, and somebody with no account, too
  const everybody = async () => Object.fromEntries((await q('SELECT uid, test_ask(uid, director) AS said FROM unnest($1::uuid[], $2::uuid[]) AS x(uid, director)',
    [asked.map(p => p.uid), asked.map(p => (p.place === "dc's own director" ? p.staff : null))])).map(r => [r.uid, r.said]))
  const settings = ['the CRM is IR\'s', 'the CRM is tied to no sub-department', 'no line of settings at all']
  const set = async i => db.exec(i === 2 ? 'DELETE FROM crm_settings WHERE id' : `INSERT INTO crm_settings VALUES (true, '${IR}') ON CONFLICT (id) DO UPDATE SET sub_department_id = ${i ? 'NULL' : `'${IR}'`}`)
  // A table read through the four, as the CRM's are.
  await db.exec(`CREATE TABLE chats(owner uuid); INSERT INTO chats SELECT id FROM hr_staff_costs WHERE id IN (SELECT id FROM hr_staff_costs ORDER BY id LIMIT 400);
    ALTER TABLE chats ENABLE ROW LEVEL SECURITY; GRANT SELECT ON chats TO authenticated;
    CREATE POLICY r ON chats FOR SELECT TO authenticated USING ((SELECT crm_my_role()) IS NOT NULL AND ((SELECT crm_sees_all()) OR owner = (SELECT crm_me())));`)
  const seen = async () => {
    const counts = []
    for (const p of people.filter((_, i) => i % 15 === 0)) { // not by seven: the cells come round every seven
      await db.exec(`SET test.uid = '${p.uid}'; SET ROLE authenticated`)
      try { counts.push(await one('SELECT count(*)::int FROM chats')) } finally { await db.exec('RESET ROLE; RESET test.uid') }
    }
    return counts
  }

  const before = []
  for (const i of settings.keys()) { await set(i); before.push(await everybody()) }
  await set(0)
  const seenBefore = await seen()
  const kinds = new Set(Object.values(before[0]).map(a => a.split(' | ').slice(2).join(' ')))
  // The people are not all alike, or the comparison would say nothing.
  for (const expected of ['- false', 'boss true', 'boss false', 'hod true', 'hod false', 'tl true', 'tl false', 'rs true', 'rs false']) assert(kinds.has(expected), `nobody here is “${expected}”: ${[...kinds]}`)
  checks++
  check(new Set(seenBefore).size >= 3, true, 'some read every chat, some one, some none')

  // ── The migration ──
  const migration = await read('../../supabase/migrations/20270103100000_crm_helpers_keep_their_plan.sql')
  await db.exec('SET check_function_bodies = on')
  await db.exec(migration)
  await db.exec(migration)
  checks++
  check(await bodies(), Object.fromEntries(Object.entries(was).map(([k, v]) => [k, `\nBEGIN\n  RETURN (${v}  );\nEND\n`])), 'each body is production\'s statement, word for word, returned')
  check(await q(`SELECT p.proname, l.lanname, p.provolatile AS volatile, p.prosecdef AS definer, p.proconfig AS config, pg_get_function_result(p.oid) AS returns,
      has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS people, has_function_privilege('service_role', p.oid, 'EXECUTE') AS server
    FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.proname = ANY ($1) ORDER BY 1`, [NAMES]),
  [['crm_me', 'uuid', true], ['crm_my_role', 'text', true], ['crm_scope', 'uuid', false], ['crm_sees_all', 'boolean', true]].map(([proname, returns, peopleMay]) => ({ proname, lanname: 'plpgsql', volatile: 's', definer: true, config: ['search_path=public'], returns, anon: false, people: peopleMay, server: true })),
  'plpgsql; otherwise as they were, and callable by whom they were')

  for (const [i, what] of settings.entries()) {
    await set(i)
    const now = await everybody()
    const differ = Object.keys(before[i]).filter(k => now[k] !== before[i][k])
    check(differ.map(k => [k, before[i][k], now[k]]).slice(0, 5), [], `${what}: every one of ${Object.keys(now).length} people gets the four answers they got`)
  }
  await set(0)
  check(await seen(), seenBefore, 'and through a row policy each reads the chats they read')

  // ── Not over a body production has changed since ──
  await db.exec(production.replace("m.crm_role = 'boss'", "m.crm_role IN ('boss')"))
  await assert.rejects(() => db.exec(migration), /crm_me is not the body this migration was written for/, 'a body changed since is not overwritten')
  checks++

  console.log(`✓ the CRM's four helpers keep their plan, and their answers: ${checks} checks, ${people.length + 2} people in ${settings.length} settings`)
} finally {
  await db.close()
}
