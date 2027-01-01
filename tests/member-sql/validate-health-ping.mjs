// Local PostgreSQL regression for 20270101171500 (health_ping(), 2027-01-01): what the watch outside Venture asks the database
// every minute, with the publishable key. The migration runs VERBATIM over production's own default privileges (read on
// 2027-01-01: a new function is authenticated's and service_role's). What is under test: it says the time and reads no table;
// it runs as its caller; only anon and authenticated may call it — nobody by way of PUBLIC, and not the service role; a READ
// ONLY transaction takes it (PostgREST runs a GET in one); running the migration again changes nothing. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const sql = await readFile(new URL('../../supabase/migrations/20270101171500_health_ping.sql', import.meta.url), 'utf8')
const one = async (text, params = []) => Object.values((await db.query(text, params)).rows[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE somebody_else;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, somebody_else;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;
  `)
  await db.exec(sql)
  await db.exec(sql)

  const fn = (await db.query(`SELECT prosecdef, provolatile, pronargs, prorettype::regtype::text AS returns, prosrc FROM pg_proc WHERE oid = 'public.health_ping()'::regprocedure`)).rows[0]
  check(fn, { prosecdef: false, provolatile: 's', pronargs: 0, returns: 'timestamp with time zone', prosrc: 'SELECT now()' }, 'runs as its caller, changes nothing, takes nothing, and reads no table')

  const grantees = (await db.query(`SELECT coalesce(r.rolname, 'PUBLIC') AS who FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee
    WHERE p.oid = 'public.health_ping()'::regprocedure AND a.grantee <> p.proowner ORDER BY 1`)).rows.map(r => r.who)
  check(grantees, ['anon', 'authenticated'], 'given to the two by name, and to nobody else')

  for (const role of ['anon', 'authenticated']) {
    await db.exec(`BEGIN READ ONLY; SET LOCAL ROLE ${role}`)
    check(await one('SELECT public.health_ping() = now()'), true, `${role} hears the time, in a READ ONLY transaction`)
    await db.exec('ROLLBACK')
  }
  for (const role of ['service_role', 'somebody_else']) {
    await db.exec(`BEGIN; SET LOCAL ROLE ${role}`)
    await assert.rejects(() => db.query('SELECT public.health_ping()'), { code: '42501' }, `${role} may not call it`)
    checks++
    await db.exec('ROLLBACK')
  }
  console.log(`health_ping: ${checks} checks passed`)
} finally {
  await db.close()
}
