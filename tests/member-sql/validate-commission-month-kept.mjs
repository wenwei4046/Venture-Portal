// Local PostgreSQL regression for 20270103080000 — a sub-department's month is worked out when something it is made of changed,
// not at every opening (2027-01-02, PR 7c of the database's lightening).
//
// The migration runs VERBATIM, twice, over the table and the two readers of 20270103040000, and over every table of the app's own
// list (lib/member/commission-month.ts › COMMISSION_TABLES, read out of that file), each with two rows here. The functions the
// engine asks are stand-ins, each reading a table the list does not have. Under test: a month is handed over while nothing
// changed, one person's part alone, and never again once a row of ANY of those tables is added, changed or taken away, one of
// those functions reads another table, the portal is another build, or the office's day is over; nothing is kept where a table is
// missing, a function asks who is calling, or the build has no name; and nobody but the server may ask. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const read = async path => (await readFile(new URL(`../../${path}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { none: undefined })[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

const app = await read('src/lib/member/commission-month.ts')
const listed = name => [...app.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`))[1].matchAll(/"([a-z_]+)"/g)].map(m => m[1])
const TABLES = listed('COMMISSION_TABLES'), FUNCTIONS = listed('COMMISSION_FUNCTIONS')
const FAIR = id(1), DC = id(2), ETHAN = id(11), SHELDON = id(12), NOBODY = id(13)
const PEOPLE = { [ETHAN]: { commission: 1234.56, bills: [{ no: 'SO-1', pay: 0.1, marginPct: null }] }, [SHELDON]: { commission: -45.05, bills: [] } }

try {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE anon;
    CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_reason text DEFAULT NULL)
      RETURNS void LANGUAGE sql AS $$ SELECT $$;
    ${TABLES.map(t => `CREATE TABLE public.${t}(id integer PRIMARY KEY, word text NOT NULL DEFAULT ''); INSERT INTO public.${t} VALUES (1), (2);`).join('\n')}
    ${FUNCTIONS.map(f => `CREATE TABLE public.only_${f}(id integer PRIMARY KEY, word text NOT NULL DEFAULT ''); INSERT INTO public.only_${f} VALUES (1), (2);
      CREATE FUNCTION public.${f}(integer) RETURNS bigint LANGUAGE sql STABLE AS 'SELECT count(*) FROM only_${f}';`).join('\n')}
    CREATE FUNCTION public.who_asks() RETURNS text LANGUAGE sql STABLE AS 'SELECT current_user::text FROM titles';
    CREATE TABLE public.later(id integer PRIMARY KEY, word text NOT NULL DEFAULT ''); INSERT INTO public.later VALUES (1), (2);
    ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO service_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;
  `)
  const kept = await read('supabase/migrations/20270103040000_arena_booths_kept.sql')
  await db.exec(kept.slice(kept.indexOf('CREATE TABLE IF NOT EXISTS public.kept_answers'), kept.indexOf("-- ── 3. The Arena's booths")))
  for (const f of ['tables_stamp(text[])', 'tables_read_by(name)']) await db.exec(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.${f} TO service_role;`)
  const migration = await read('supabase/migrations/20270103080000_commission_month_kept.sql')
  await db.exec(migration)
  await db.exec(migration)

  const ask = (staff = ETHAN, over = {}) => {
    const a = { sub: FAIR, month: '2026-12-01', build: 'dpl_A', tables: TABLES, functions: FUNCTIONS, ...over }
    return one('SELECT public.commission_month_kept($1, $2, $3, $4, $5, $6)', [a.sub, a.month, a.build, a.tables, a.functions, staff])
  }
  /** As the app does: under the stamp and the tables it was told before it read anything. */
  const keep = ({ stamp, tables }, people = PEOPLE, over = {}) => q('SELECT public.commission_month_keep($1, $2, $3, $4, $5)',
    [over.sub ?? FAIR, over.month ?? '2026-12-01', stamp, tables, people === null ? null : JSON.stringify(people)])
  /** Kept now, and handed over. */
  const keepNow = async () => { await keep(await ask()); check((await ask()).kept?.one, PEOPLE[ETHAN], 'handed over as it was worked out') }

  // ── as the server, which is who asks ──
  await db.exec('SET ROLE service_role')
  check(Object.keys(await ask()), ['stamp', 'tables'], 'nothing kept yet: worked out, and under which stamp')
  check((await ask()).tables, [...TABLES, ...FUNCTIONS.map(f => `only_${f}`)].sort(), 'of the tables the engine reads and the ones the functions it asks read')
  await keepNow()
  check((await ask(SHELDON)).kept, { one: PEOPLE[SHELDON] }, 'another reader: their own part, to the cent, and nobody else’s')
  check((await ask(NOBODY)).kept, { one: null }, 'somebody not in the month: kept, with nothing of theirs')
  check(Object.keys(await ask(ETHAN, { month: '2026-11-01' })), ['stamp', 'tables'], 'another month is another answer')
  check(Object.keys(await ask(ETHAN, { sub: DC })), ['stamp', 'tables'], 'another sub-department is another answer')
  check(Object.keys(await ask(ETHAN, { build: 'dpl_B' })), ['stamp', 'tables'], 'another build of the portal works it out itself')
  await keep(await ask(ETHAN, { sub: DC }), null, { sub: DC })
  check(await ask(ETHAN, { sub: DC }), { kept: null }, 'a month with nothing imported is kept as that')
  check(await ask(ETHAN, { build: '' }), {}, 'a build with no name keeps nothing')
  check(await ask(SHELDON, { sub: id(3), tables: [...TABLES, 'not_there'] }), {}, 'a table that is not there: nothing may be kept')
  check(await ask(SHELDON, { sub: id(3), functions: ['who_asks'] }), {}, 'a function that asks who is calling: nothing may be kept')
  check(await ask(SHELDON, { sub: id(3), functions: ['who_asks', ...FUNCTIONS] }), {}, '…wherever it stands among them')
  check(await ask(SHELDON, { sub: id(3), functions: ['not_a_function'] }), {}, 'nor one that is not there')
  await keep({ stamp: 'dpl_A 2026-01-01 older', tables: TABLES })
  check(Object.keys(await ask()), ['stamp', 'tables'], 'one that began before a change and came late is not handed over')
  await db.exec('RESET ROLE')

  // ── a row of any table of the list: added, changed, taken away ──
  for (const table of [...TABLES, ...FUNCTIONS.map(f => `only_${f}`)]) {
    for (const [what, sql] of [
      ['changed', `UPDATE public.${table} SET word = 'x' WHERE id = 2`], ['added', `INSERT INTO public.${table} VALUES (3)`], ['taken away', `DELETE FROM public.${table} WHERE id = 3`],
    ]) {
      await keep(await ask())
      assert.ok((await ask()).kept)
      await q(sql)
      check(Object.keys(await ask()), ['stamp', 'tables'], `a row of ${table} ${what}: worked out again`)
    }
  }
  await keepNow()
  await db.exec(`CREATE FUNCTION public.some_rule() RETURNS integer LANGUAGE sql AS 'SELECT 1'`)
  check(Object.keys(await ask()), ['stamp', 'tables'], 'a function of ours changed: worked out again')
  await keepNow()
  const tomorrow = (await one('SELECT stamp FROM kept_answers WHERE key = $1', [`${FAIR}|2026-12-01`])).replace(/ \d{4}-\d\d-\d\d /, ' 2026-12-31 ')
  await q('UPDATE kept_answers SET stamp = $1 WHERE key = $2', [tomorrow, `${FAIR}|2026-12-01`])
  check(Object.keys(await ask()), ['stamp', 'tables'], 'yesterday’s is not handed over today')

  await q(`UPDATE kept_answers SET sources = sources || 'gone'::text WHERE key = $1`, [`${FAIR}|2026-12-01`])
  check(Object.keys(await ask()), ['stamp', 'tables'], 'one made of a table that is there no more is not handed over')

  // ── a function the engine asks starts to read another table ──
  await keepNow()
  await q(`UPDATE public.later SET word = 'x' WHERE id = 1`)
  check((await ask()).kept?.one, PEOPLE[ETHAN], 'a table nothing of this reads: the month stands')
  await db.exec(`CREATE OR REPLACE FUNCTION public.${FUNCTIONS[0]}(integer) RETURNS bigint LANGUAGE sql STABLE AS 'SELECT count(*) FROM later'`)
  check((await ask()).tables.includes('later'), true, 'worked out again, and that table with the rest from now on')
  await keepNow()
  await q(`UPDATE public.later SET word = 'y' WHERE id = 1`)
  check(Object.keys(await ask()), ['stamp', 'tables'], 'a row of it changed: worked out again')

  // ── the server's alone ──
  check(await q(`SELECT p.proname AS name, has_function_privilege('anon', p.oid, 'execute') AS anon, has_function_privilege('authenticated', p.oid, 'execute') AS signed_in, has_function_privilege('service_role', p.oid, 'execute') AS server
    FROM pg_proc p WHERE p.proname LIKE 'commission_month%' ORDER BY 1`), ['commission_month_keep', 'commission_month_kept'].map(name => ({ name, anon: false, signed_in: false, server: true })), 'granted to the server and nobody else')
  for (const role of ['authenticated', 'anon']) for (const call of [
    `SELECT public.commission_month_kept('${FAIR}', '2026-12-01', 'dpl_A', '{titles}', '{}', '${ETHAN}')`, `SELECT public.commission_month_keep('${FAIR}', '2026-12-01', 's', '{titles}', '{}')`,
    'SELECT answer FROM public.kept_answers',
  ]) {
    await db.exec(`SET ROLE ${role}`)
    await assert.rejects(() => q(call), /permission denied/, `${role} may not: ${call}`)
    checks++
    await db.exec('RESET ROLE')
  }

  console.log(`commission month kept: ${checks} checks passed (${TABLES.length} tables)`)
} finally {
  await db.close()
}
