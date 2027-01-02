// Local PostgreSQL regression for 20270103140000 (health_load(), 2027-01-02): how hard the database works, asked every minute by the watch
// outside Venture. The migration runs VERBATIM but for the key's SHA-256, which here is a made-up key's, over production's own
// default privileges. Under test: only that key opens it — not none, not another, not the hash itself —; it says six whole numbers and
// nothing else; it runs as its owner, in a READ ONLY transaction; anon alone may call it, by name; until a key is made, nobody's
// opens it. What it counts was held against pg_stat_activity on production. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const sql = (await readFile(new URL('../../supabase/migrations/20270103140000_health_load.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const sha = text => createHash('sha256').update(text).digest('hex')
const HASH = /'([0-9a-f]{64})'/g
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const as = async (role, text, params = []) => {
  await db.exec(`BEGIN READ ONLY; SET LOCAL ROLE ${role}`)
  try { return Object.values((await db.query(text, params)).rows[0])[0] } finally { await db.exec('ROLLBACK') }
}

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE somebody_else;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, somebody_else;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;
  `)
  check([...sql.matchAll(HASH)].length, 1, 'one hash, and no key, stands in the migration')
  const KEY = 'a-key-made-for-this-test'
  await db.exec(sql.replace(HASH, `'${sha(KEY)}'`))
  await db.exec(sql.replace(HASH, `'${sha(KEY)}'`))

  const said = await as('anon', 'SELECT public.health_load($1)', [KEY])
  check(Object.keys(said).sort(), ['api', 'busy', 'most', 'slow_ms', 'stuck', 'used'], 'six numbers, and nothing else')
  check(Object.values(said).every(v => Number.isInteger(v) && v >= 0) && said.most > 0, true, 'whole ones')
  for (const [what, key] of [['no key', null], ['an empty one', ''], ['another', 'a-key-made-for-this-tesT'], ['the hash itself', sha(KEY)], ['a blank after it', `${KEY} `]]) {
    await assert.rejects(() => as('anon', 'SELECT public.health_load($1)', [key]), { code: '42501', message: 'Not open to you.' }, what)
    checks++
  }

  const fn = (await db.query(`SELECT prosecdef, provolatile, proconfig, prorettype::regtype::text AS returns FROM pg_proc WHERE oid = 'public.health_load(text)'::regprocedure`)).rows[0]
  check(fn, { prosecdef: true, provolatile: 's', proconfig: ['search_path=""'], returns: 'jsonb' }, 'as its owner, changing nothing, with no search path to lead it astray')
  const grantees = (await db.query(`SELECT coalesce(r.rolname, 'PUBLIC') AS who FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee
    WHERE p.oid = 'public.health_load(text)'::regprocedure AND a.grantee <> p.proowner ORDER BY 1`)).rows.map(r => r.who)
  check(grantees, ['anon'], 'given to the publishable key by name, and to nobody else: no signed-in person, no AI connector, no server')
  for (const role of ['authenticated', 'service_role', 'somebody_else']) {
    await assert.rejects(() => as(role, 'SELECT public.health_load($1)', [KEY]), { code: '42501' }, `${role} may not call it`)
    checks++
  }

  // As the file stands before a key is made: a hash nothing has.
  await db.exec(sql.replace(HASH, `'${'0'.repeat(64)}'`))
  await assert.rejects(() => as('anon', 'SELECT public.health_load($1)', ['0'.repeat(64)]), { code: '42501' }, 'no key yet: shut')
  checks++
  console.log(`health_load: ${checks} checks passed`)
} finally {
  await db.close()
}
