// The Audit Log's old lines that no person wrote, moved out of the database into R2 (2027-01-02, PR 9 of the database's lightening —
// Loo: "3. can": moved, not deleted).
//
//   node --env-file=.env.local scripts/audit-to-r2.mjs                     # how many lines it would copy; writes nothing
//   node --env-file=.env.local scripts/audit-to-r2.mjs --copy              # copies them, reads every file back
//   node --env-file=.env.local scripts/audit-to-r2.mjs --check             # the files against the database, line for line
//   node --env-file=.env.local scripts/audit-to-r2.mjs --row <row key>     # one customer's old lines, out of R2
//
// It copies and never deletes: the lines leave the database by a statement of their own, run by hand once --check says every one of
// them is in R2 (`.claude/rules/portal-wide/permissions.md` › THE APP-WIDE HISTORY). What it takes: the machines' lines (no
// actor) of the two tables that are recorded for people alone since mig 20270103090000, so there are no new ones.
//
// Where: the private R2 bucket, `audit-archive/2027-01-02/<table>/<n>.csv.gz`, and `manifest.json` beside them. `audit-archive` is no
// bucket of `file_buckets`, so no page, no link and no sweep of the portal's knows of it: only whoever holds R2's key reads it. The
// lines are the database's own text of a row (the first line the columns; a value with a comma in quotes, a quote or a backslash inside
// one doubled), so nothing is rounded or re-written on the way. To read one in SQL: ('(' || line || ')')::<a row of those columns>.
//
// The database's key is read from the environment — never pass it on the command line. R2 is reached with Cloudflare's own tool and the
// sign-in this computer has (`npx wrangler login`).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

const TABLES = ['lead_contacts', 'report_branches']
const PRIVATE_BUCKET = 'houzs-venture-files'
const FOLDER = 'audit-archive/2027-01-02'
const COLUMNS = ['id', 'occurred_at', 'actor_id', 'actor_source', 'table_name', 'row_key', 'op', 'changed', 'txid', 'needs', 'old_row', 'new_row']
const PAGE = 1000 // what PostgREST gives at most
const PAGES_A_FILE = 10

const args = process.argv.slice(2)
const mode = args.includes('--copy') ? 'copy' : args.includes('--check') ? 'check' : args.includes('--row') ? 'row' : 'count'
const row = mode === 'row' ? args[args.indexOf('--row') + 1] : null

const need = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
const missing = need.filter(k => !process.env[k]?.trim())
if (missing.length || (mode === 'row' && !row)) {
  console.error(missing.length ? `Missing in the environment: ${missing.join(', ')} (run with --env-file=.env.local).` : 'Name the row: --row <row key>.')
  process.exit(2)
}
const env = Object.fromEntries(need.map(k => [k, process.env[k].trim()]))

const md5 = bytes => createHash('md5').update(bytes).digest('hex')
const wait = ms => new Promise(r => setTimeout(r, ms))

// ── The database: only ever asked to read ──
async function ask(query, headers = {}) {
  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/audit_events?${query}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, ...headers },
  })
  if (!res.ok) throw new Error(`The database answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return res
}
const machines = table => `table_name=eq.${table}&actor_id=is.null`
async function countOf(table) {
  const res = await ask(`select=id&${machines(table)}&limit=1`, { Prefer: 'count=exact' })
  return Number(res.headers.get('content-range').split('/')[1])
}
/** One page as the database's own CSV: the header's line, then a line a row (a line break inside a value is written \n there). */
async function page(table, after) {
  const text = await (await ask(`select=${COLUMNS.join(',')}&${machines(table)}&id=gt.${after}&order=id.asc&limit=${PAGE}`, { Accept: 'text/csv' })).text()
  if (!text.trim()) return { rows: [], ids: [] } // no row: no header's line either
  const lines = text.replace(/\n$/, '').split('\n')
  if (lines[0] !== COLUMNS.join(',')) throw new Error(`Other columns than asked for: ${lines[0].slice(0, 120)}`)
  const rows = lines.slice(1).filter(Boolean)
  const ids = rows.map(l => Number(l.slice(0, l.indexOf(','))))
  // A row is one line, and its number comes first: anything else, and the file would not be the table.
  if (ids.some((v, i) => !Number.isSafeInteger(v) || v <= (i ? ids[i - 1] : after))) throw new Error(`A page after ${after} is not one line a row`)
  return { rows, ids }
}

// ── R2 ──
/** One file through Cloudflare's tool, by way of a file of our own that is gone as soon as it was read. */
function wrangler(verb, name, bytes, type) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-to-r2-'))
  const file = join(dir, 'file')
  try {
    if (bytes) writeFileSync(file, bytes)
    execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', verb, `${PRIVATE_BUCKET}/${FOLDER}/${name}`, '--remote', '--file', file, ...(type ? ['--content-type', type] : [])], { stdio: 'pipe', encoding: 'utf8' })
    return existsSync(file) ? readFileSync(file) : null
  } catch (error) {
    const said = `${error.stdout ?? ''}${error.stderr ?? ''}`
    if (verb === 'get' && /key does not exist/i.test(said)) return null
    throw new Error(`R2, ${verb} ${name}: ${said.trim().slice(-400) || error.message}`)
  } finally {
    if (existsSync(file)) unlinkSync(file)
    rmdirSync(dir) // an empty folder, or it stays
  }
}
const get = name => wrangler('get', name)
/** Never over a file already there, unless it is the same; then read back. */
function put(name, bytes, type) {
  const there = get(name)
  if (there && md5(there) !== md5(bytes)) throw new Error(`${name} is there already, and is another file`)
  if (!there) wrangler('put', name, bytes, type)
  const back = there ?? get(name)
  if (!back || md5(back) !== md5(bytes)) throw new Error(`${name} reads back different`)
}
function manifest() {
  const bytes = get('manifest.json')
  if (!bytes) throw new Error('No manifest in R2: nothing has been copied, or a copy did not finish.')
  return JSON.parse(bytes.toString('utf8'))
}
/** A file's rows, once its bytes are the ones the manifest names. */
function rowsOf(file) {
  const bytes = get(file.name)
  if (!bytes || md5(bytes) !== file.md5) throw new Error(`${file.name} is not the file the manifest names`)
  const lines = gunzipSync(bytes).toString('utf8').split('\n')
  const rows = lines.slice(1, -1)
  if (lines[0] !== COLUMNS.join(',') || rows.length !== file.lines) throw new Error(`${file.name}: ${rows.length} lines, the manifest says ${file.lines}`)
  return rows
}

if (mode === 'count') {
  for (const table of TABLES) console.log(`${table}: ${await countOf(table)} lines no person wrote`) // counted one by one: some seconds of the database's time
  console.log('Nothing copied. Add --copy to copy.')
}

if (mode === 'copy') {
  const files = []
  for (const table of TABLES) {
    let after = 0
    for (let n = 1; ; n++) {
      const rows = []
      const ids = []
      while (rows.length < PAGE * PAGES_A_FILE) {
        const p = await page(table, after)
        rows.push(...p.rows)
        ids.push(...p.ids)
        if (p.ids.length) after = p.ids.at(-1)
        if (p.rows.length < PAGE) break
        await wait(150) // the database has other people to answer
      }
      if (!rows.length) break
      const text = `${COLUMNS.join(',')}\n${rows.join('\n')}\n`
      const bytes = gzipSync(text, { level: 9 })
      const name = `${table}/${String(n).padStart(3, '0')}.csv.gz`
      put(name, bytes, 'application/gzip')
      files.push({ name, table, lines: rows.length, first: ids[0], last: ids.at(-1), sum: ids.reduce((a, b) => a + b, 0), bytes: bytes.byteLength, text: Buffer.byteLength(text), md5: md5(bytes) })
      console.log(`  ${name}: ${rows.length} lines, ${(bytes.byteLength / 1048576).toFixed(1)} MB, read back the same`)
      if (rows.length < PAGE * PAGES_A_FILE) break
    }
  }
  const of = table => files.filter(f => f.table === table)
  const tables = Object.fromEntries(TABLES.map(t => [t, { lines: of(t).reduce((a, f) => a + f.lines, 0), last: of(t).at(-1)?.last ?? 0, sum: of(t).reduce((a, f) => a + f.sum, 0) }]))
  const about = 'The lines of public.audit_events that no person wrote, of the tables below, as they stood when they left the database: PostgreSQL\'s own text of a row, a line a row, the first line the columns; a value with a comma in quotes, a quote or a backslash inside one doubled. To read one in SQL: (\'(\' || line || \')\')::<a row of those columns>.'
  put('manifest.json', Buffer.from(JSON.stringify({ about, copied_at: new Date().toISOString(), columns: COLUMNS, tables, files }, null, 1)), 'application/json')
  console.log(JSON.stringify(tables))
  console.log(`${files.length} files, ${(files.reduce((a, f) => a + f.bytes, 0) / 1048576).toFixed(1)} MB in R2 (${(files.reduce((a, f) => a + f.text, 0) / 1048576).toFixed(0)} MB as text).`)
}

if (mode === 'check') {
  const { files, tables } = manifest()
  let bad = 0
  for (const table of TABLES) {
    let after = 0
    let same = 0
    for (const file of files.filter(f => f.table === table)) {
      const kept = rowsOf(file)
      for (let i = 0; i < kept.length; i += PAGE) {
        const part = kept.slice(i, i + PAGE)
        const live = await page(table, after)
        const differs = live.rows.length < part.length ? part.length : part.filter((l, k) => l !== live.rows[k]).length
        same += part.length - differs
        bad += differs
        after = live.ids[part.length - 1] ?? after
        await wait(150)
      }
    }
    const more = (await page(table, after)).rows.length // a line the files do not have
    bad += more + Math.abs(same - tables[table].lines)
    console.log(`${table}: ${same} of ${tables[table].lines} lines in R2 are the database's, letter for letter${more ? `; the database has ${more === PAGE ? 'at least ' : ''}${more} more` : ', and it has no other'}`)
  }
  console.log(bad ? 'NOT THE SAME — delete nothing.' : 'The same. What may leave the database:')
  if (!bad) for (const table of TABLES) console.log(`  ${table}: ${tables[table].lines} lines, up to id ${tables[table].last}, ids adding up to ${tables[table].sum}`)
  process.exitCode = bad ? 1 : 0
}

if (mode === 'row') {
  const { files } = manifest()
  console.log(COLUMNS.join(','))
  for (const file of files) for (const line of rowsOf(file)) if (line.includes(`,${row},`)) console.log(line)
}
