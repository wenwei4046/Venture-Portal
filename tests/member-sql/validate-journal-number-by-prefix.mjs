// Local PostgreSQL regression for 20261215233000 (2026-12-15, a receipt refused: "duplicate key value violates unique
// constraint journal_entries_entry_no_key"). post_journal_entry numbered from the entries DATED in the month; an
// amended invoice's entry had moved to November with its December number, so the next December posting asked for that
// number again. Production's own body runs here (loan-repayment-production.sql, md5-checked) over stand-in tables; the
// migration is applied VERBATIM. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create type public.gl_segment as enum ('treasury', 'corporate', 'finance', 'unallocated');
  create table public.journal_entries (id uuid primary key default gen_random_uuid(),
    entry_no varchar constraint journal_entries_entry_no_key unique,
    transaction_date date not null, period_month date not null, description text not null, reference_type text,
    reference_id uuid, total_amount numeric(15,2) not null, segment public.gl_segment, created_by uuid not null);
  create table public.journal_lines (id uuid primary key default gen_random_uuid(),
    entry_id uuid not null references public.journal_entries(id), account_code text not null, debit numeric(15,2),
    credit numeric(15,2), description text);
`)

// Only post_journal_entry out of the file: the loan functions beside it read tables this check has no use for.
const production = await text('./loan-repayment-production.sql')
const start = production.search(/CREATE OR REPLACE FUNCTION public\.post_journal_entry\(/i)
const open = production.indexOf('$function$', start)
const end = production.indexOf('$function$', open + 10) + 10
assert.ok(start >= 0 && open > start && end > open, 'post_journal_entry is in loan-repayment-production.sql')
await db.exec(`${production.slice(start, end)};
  revoke all on function public.post_journal_entry(date, text, text, uuid, uuid, jsonb, public.gl_segment) from public;
  grant execute on function public.post_journal_entry(date, text, text, uuid, uuid, jsonb, public.gl_segment) to service_role;`)
const body = async () => (await q(`select prosrc from pg_proc where proname = 'post_journal_entry'`))[0].prosrc
const before = await body()
check((await q(`select md5($1) m`, [before]))[0].m, 'a682bcdec54abfaf1fef97955fe86d53', "production's body, as it was read")

const post = async date => {
  const lines = [{ account_code: '3000', debit: 100 }, { account_code: '3036', credit: 100 }]
  const [{ id }] = await q(`select post_journal_entry($1::date, 'x', null, null, gen_random_uuid(), $2::jsonb, 'corporate') id`, [date, JSON.stringify(lines)])
  return (await q(`select entry_no from journal_entries where id = $1`, [id]))[0].entry_no
}
const amend = (no, date) => q(`update journal_entries set transaction_date = $2::date, period_month = date_trunc('month', $2::date) where entry_no = $1`, [no, date])

check(await post('2026-12-15'), 'JE-202612-0001', 'a month starts at 1')
check(await post('2026-12-15'), 'JE-202612-0002', 'and counts on')
await amend('JE-202612-0002', '2026-11-30')

// ── Before: the bug ─────────────────────────────────────────────────────────────────────────────────────────────
await assert.rejects(post('2026-12-09'), /journal_entries_entry_no_key/, "production's body asks for the moved entry's number")
checks++

// ── The migration ───────────────────────────────────────────────────────────────────────────────────────────────
await db.exec(await text('../../supabase/migrations/20261215233000_journal_number_by_prefix.sql'))
check(await body(), before.replace('WHERE period_month = v_period_month;', "WHERE entry_no LIKE 'JE-' || v_period_key || '-%';"), 'one line of the body changed')
check((await q(`select has_function_privilege('authenticated', p.oid, 'execute') a, has_function_privilege('anon', p.oid, 'execute') n,
  has_function_privilege('service_role', p.oid, 'execute') s from pg_proc p where proname = 'post_journal_entry'`))[0],
  { a: false, n: false, s: true }, 'its grants are kept')
check(await post('2026-12-09'), 'JE-202612-0003', 'the next December number, past the moved entry')
check(await post('2026-12-09'), 'JE-202612-0004', 'and on')
check(await post('2026-11-30'), 'JE-202611-0001', "November counts its own numbers, not the December number dated in it")
check(await post('2026-11-30'), 'JE-202611-0002', 'and on')
check((await q(`select count(*)::int n from journal_lines`))[0].n, 12, 'two lines an entry')

console.log(`journal number by prefix: ${checks} checks passed`)
await db.close()
