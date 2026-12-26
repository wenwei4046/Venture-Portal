// Marketing's own P&L and Cash Flow for its people's AIs, 20261226050000 (2026-12-26), run VERBATIM on a local PostgreSQL:
// who may ask, what of the ledger they are handed — Marketing's figures and nobody's words — and that it writes nothing.
// What the portal works out of it: src/lib/report-reads.test.ts, over the same marketing-pool.fixture.json. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const file = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r/g, '')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [MANAGER, SELLER] = [1, 2].map(id)
const { tables, ledger } = JSON.parse(await file('./marketing-pool.fixture.json'))

await db.exec(`
  set timezone = 'UTC';
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated;
  create type dept_pool_txn_type as enum ('np_in', 'expense_out', 'inter_billing_out', 'void_in');
  create type gl_segment as enum ('marketing', 'hr', 'corporate');
  create table users (id uuid primary key, acts text[]);
  create function has_any_action(p_wants text[]) returns boolean language plpgsql stable security definer as $$ begin return (select acts && p_wants from public.users where id = auth.uid()); end $$;
  insert into users values ('${MANAGER}', '{marketing_pool.view}'), ('${SELLER}', '{marketing.view}');
  create table departments (id uuid primary key, name text);
  create table journal_entries (id uuid primary key, transaction_date date, description text, segment gl_segment, is_reversed boolean not null default false);
  create table journal_lines (id serial primary key, entry_id uuid, account_code varchar, debit numeric(15,2), credit numeric(15,2), description text);
  create table report_layouts (report_key text primary key, layout jsonb);
  create table dept_pools (id uuid primary key, department_id uuid, transaction_type dept_pool_txn_type, amount numeric(15,2), description text, created_at timestamptz);
  create table payment_vouchers (id uuid primary key, voucher_no text, status text);
  create table payment_voucher_sources (id serial primary key, voucher_id uuid, role text, account_code varchar, amount numeric(15,2));
  create table bank_accounts (gl_account_code text, status text);
`)
for (const d of tables.departments) await db.query('insert into departments values ($1, $2)', [id(d.id), d.name])
for (const [i, e] of tables.entries.entries()) {
  await db.query('insert into journal_entries values ($1, $2, $3, $4, $5)', [id(100 + i), e.transaction_date, e.description, e.segment, e.is_reversed])
  for (const [code, debit, credit] of e.lines) await db.query('insert into journal_lines (entry_id, account_code, debit, credit, description) values ($1, $2, $3, $4, $5)', [id(100 + i), code, debit, credit, 'Tan Ah Kow'])
}
for (const l of tables.layouts) await db.query('insert into report_layouts values ($1, $2)', [l.report_key, JSON.stringify(l.layout)])
for (const p of tables.pools) await db.query('insert into dept_pools values ($1, $2, $3, $4, $5, $6)', [id(p.id), id(p.department_id), p.transaction_type, p.amount, p.description, p.created_at])
for (const v of tables.vouchers) {
  await db.query('insert into payment_vouchers values ($1, $2, $3)', [id(v.id), v.voucher_no, v.status])
  await db.query("insert into payment_voucher_sources (voucher_id, role, account_code, amount) values ($1, 'primary', '9040', 1)", [id(v.id)])
  for (const [code, amount] of v.slices) await db.query("insert into payment_voucher_sources (voucher_id, role, account_code, amount) values ($1, 'mirror', $2, $3)", [id(v.id), code, amount])
}
await db.exec(`insert into bank_accounts values ('3000', 'active'), ('3010', 'closed'), (null, 'active')`)

await db.exec(await file('../../supabase/migrations/20260703130000_bank_gl_codes_function.sql'))
await db.exec(await file('../../supabase/migrations/20260820020000_bridge_ref_flags.sql'))
const migration = await file('../../supabase/migrations/20261226050000_marketing_pool_ledger.sql')
await db.exec(migration)
await db.exec(migration)

const as = async (who, role = 'authenticated') => {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ?? ''])
  await db.exec(`set role ${role}`)
}
const code = async text => { try { await db.query(text); return null } catch (e) { return e.code } }

// ── Who ──
await as(SELLER)
check(await code('select marketing_pool_ledger()'), '42501', 'Marketing’s pages are not its pool')
await as(null)
check(await code('select marketing_pool_ledger()'), '42501', 'nor somebody with no login')
await as(null, 'anon')
check(await code('select marketing_pool_ledger()'), '42501', 'the publishable key alone may not run it')
await as(MANAGER)
check(await code('select 1 from journal_lines'), '42501', 'the ledger itself stays closed to them')

// ── What ──
await db.exec('begin read only')
const { rows: [{ said }] } = await db.query('select marketing_pool_ledger() said')
await db.exec('commit')
const bySlice = (a, b) => (a.voucher_no + a.account_code < b.voucher_no + b.account_code ? -1 : 1)
check({ ...said, slices: [...said.slices].sort(bySlice) }, { ...ledger, slices: [...ledger.slices].sort(bySlice) }, 'Marketing’s own figures: no void, no other department’s, by the day as it is kept')
check(JSON.stringify(said).match(/Tan|Ah Kow|Notion|Carres|Facebook|share/i), null, 'and nobody’s words')

// ── The bridge reads the same rows ──
const bridge = await file('../../src/lib/inter-billing-cash-flow.ts')
for (const filter of ["'transaction_type', 'inter_billing_out'", "'transaction_type', 'np_in'", "'transaction_type', 'expense_out'", "'description', 'PV HV-OR-%'"]) check(bridge.includes(filter), true, `the page’s bridge still asks for ${filter}`)
for (const like of bridge.match(/description\.like\.([^,']+)/g).map(m => m.slice('description.like.'.length))) check(migration.includes(`LIKE '${like}'`), true, `payroll’s rounds are asked for as the page asks: ${like}`)

console.log(`marketing pool ledger: ${checks} checks passed`)
