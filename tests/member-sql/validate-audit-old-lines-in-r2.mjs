// Local PostgreSQL regression for 20270103130000 — the Audit Log's old lines that no person wrote leave the database once they are in R2
// (2027-01-02, PR 9 of the database's lightening). The migration runs VERBATIM over a log with as many lines as production had, under
// the same numbers, the other lines in between. Under test: every line a file holds leaves and no other does — a person's, another
// table's, one written later —; a second run finds nothing to do; where the lines are not the ones the file holds, nothing leaves.
// No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const sql = (await readFile(new URL('../../supabase/migrations/20270103130000_audit_old_lines_in_r2.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

try {
  const files = [...sql.matchAll(/^SELECT pg_temp\.leave\('(\w+)', (\d+), (\d+), (\d+)\); -- (\S+)$/gm)].map(([, table, first, last, lines, name]) => ({ table, first: +first, last: +last, lines: +lines, name }))
  check([files.length, files.reduce((a, f) => a + f.lines, 0)], [13, 113166], 'thirteen files, and every line of them')
  // As production counted them by itself on 2027-01-02, once no more could come. A wrong number in between is caught as it runs: another count than the file's.
  const COUNTED = { lead_contacts: [7661, 191317, 100327], report_branches: [84683, 190343, 12839] }
  for (const [table, counted] of Object.entries(COUNTED)) {
    const mine = files.filter(f => f.table === table)
    check([mine[0].first, mine.at(-1).last, mine.reduce((a, f) => a + f.lines, 0)], counted, `${table}: from its first line to its last`)
  }
  for (const table of ['lead_contacts', 'report_branches']) {
    const mine = files.filter(f => f.table === table)
    check(mine.every((f, i) => f.first <= f.last && (!i || f.first > mine[i - 1].last)), true, `${table}: no line in two files`)
  }

  await db.exec(sql) // a database without the log: nothing to do
  checks++
  await db.exec(`
    -- No unique number here: a person's line and another table's may have a machine's, and must stay all the same.
    CREATE TABLE audit_events(id bigint NOT NULL, table_name text NOT NULL, actor_id uuid, op text, new_row jsonb);
    CREATE INDEX audit_events_table ON audit_events(table_name, id);`)
  // Each file's lines, from its first number to its last; beside them what must stay.
  const fill = async () => {
    await db.exec('TRUNCATE audit_events')
    for (const f of files) {
      await q(`INSERT INTO audit_events SELECT $1::bigint + n, $2, NULL, 'UPDATE' FROM generate_series(0, $3::integer - 2) n`, [f.first, f.table, f.lines])
      await q(`INSERT INTO audit_events VALUES ($1, $2, NULL, 'UPDATE')`, [f.last, f.table])
    }
    const last = Math.max(...files.map(f => f.last))
    await db.exec(`
      -- A person's lines, among the numbers the files cover and after them.
      INSERT INTO audit_events SELECT n, t, '00000000-0000-4000-8000-000000000001', 'UPDATE' FROM generate_series(7000, ${last + 400}, 37) n, (VALUES ('lead_contacts'), ('report_branches')) x(t);
      -- Other tables' lines, machines' too.
      INSERT INTO audit_events SELECT n, 'sales_orders', NULL, 'UPDATE' FROM generate_series(7001, ${last + 400}, 41) n;
      -- Written after the copy.
      INSERT INTO audit_events SELECT n, t, NULL, 'UPDATE' FROM generate_series(${last + 1000}, ${last + 1010}) n, (VALUES ('lead_contacts')) x(t);`)
  }
  await fill()
  const held = files.map(f => `(table_name = '${f.table}' AND actor_id IS NULL AND id BETWEEN ${f.first} AND ${f.last})`).join(' OR ')
  check(await one(`SELECT count(*)::int FROM audit_events WHERE ${held}`), 113166, 'the log as it was: every line the files hold')
  const rest = () => q(`SELECT count(*)::int AS n, sum(id)::text AS sum, count(*) FILTER (WHERE actor_id IS NOT NULL)::int AS people, count(*) FILTER (WHERE table_name = 'sales_orders')::int AS others,
    count(*) FILTER (WHERE actor_id IS NULL AND table_name = 'lead_contacts')::int AS later FROM audit_events WHERE NOT (${held})`).then(r => r[0])
  const stays = await rest()
  check([stays.people > 1000, stays.others > 1000, stays.later], [true, true, 11], 'and, among them, what must stay')

  await db.exec(sql)
  check(await one('SELECT count(*)::int FROM audit_events'), stays.n, 'what the files hold has left, and nothing else')
  check(await rest(), stays, "a person's lines, other tables', and what was written later: all there")
  await db.exec(sql)
  check(await rest(), stays, 'a second run finds nothing to do')

  // ── Where they are not the lines the file holds ──
  for (const [what, change] of [
    ['one is missing', `DELETE FROM audit_events WHERE id = ${files[4].first} AND table_name = '${files[4].table}' AND actor_id IS NULL`],
    ['one is a person\'s after all', `UPDATE audit_events SET actor_id = '00000000-0000-4000-8000-000000000001' WHERE id = ${files[12].first} AND table_name = '${files[12].table}' AND actor_id IS NULL`],
  ]) {
    await fill()
    await db.exec(change)
    const before = await one('SELECT count(*)::int FROM audit_events')
    await assert.rejects(() => db.exec(`BEGIN; ${sql} COMMIT;`), /its file in R2 holds \d+: nothing is taken out/, what)
    await db.exec('ROLLBACK')
    check(await one('SELECT count(*)::int FROM audit_events'), before, `${what}: nothing leaves`)
  }
  console.log(`✓ the Audit Log's old lines leave once they are in R2: ${checks} checks`)
} finally {
  await db.close()
}
