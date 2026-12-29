// What departments paid the Venture Pool with no bank movement, 20261229120000 (2026-12-29), run VERBATIM on a local
// PostgreSQL: who may ask, which rows they are handed, and which of them are the directors' 5%. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [READER, TREASURY, SELLER] = [1, 2, 3].map(id)

await db.exec(`
  set timezone = 'UTC';
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated;
  create table users (id uuid primary key, acts text[]);
  create function has_any_action(p_wants text[]) returns boolean language plpgsql stable security definer as $$ begin return (select acts && p_wants from public.users where id = auth.uid()); end $$;
  insert into users values ('${READER}', '{venture_pool.view}'), ('${TREASURY}', '{treasury.view}'), ('${SELLER}', '{marketing.view}');
  create type dept_pool_txn_type as enum ('np_in', 'expense_out', 'inter_billing_out', 'void_out');
  create table departments (id uuid primary key, name text, is_internal boolean);
  create table dept_pools (id uuid primary key, department_id uuid, transaction_type dept_pool_txn_type, amount numeric(15,2), description text, created_at timestamptz);
  create table payment_vouchers (id uuid primary key, voucher_no text, invoice_id uuid);
  create table invoice_lines (id serial primary key, invoice_id uuid, category_code text);
  insert into departments values ('${id(10)}', 'Venture Office', true), ('${id(11)}', 'Director', false);
  insert into payment_vouchers values ('${id(20)}', 'HV-OR-202612-0999', '${id(30)}'), ('${id(21)}', 'HV-OR-202612-0860', '${id(31)}'), ('${id(22)}', 'HV-PV-202612-0001', null);
  insert into invoice_lines (invoice_id, category_code) values ('${id(30)}', '5070'), ('${id(31)}', '5050');
  insert into dept_pools values
    ('${id(41)}', '${id(10)}', 'np_in', 4442.12, 'PV HV-OR-202612-0860: Venture (Office) cash offset', '2026-12-07T06:31:13Z'),
    ('${id(40)}', '${id(10)}', 'np_in', 4195.28, 'PV HV-OR-202612-0999: Venture (Office) cash offset', '2026-01-31T04:00:00Z'),
    ('${id(42)}', '${id(10)}', 'inter_billing_out', 400, null, '2026-12-21T04:34:33Z'),
    ('${id(43)}', '${id(11)}', 'inter_billing_out', 4195.28, 'PV HV-OR-202612-0999: Inter-billing — Director', '2026-01-31T04:00:00Z');
`)
const migration = (await readFile(new URL('../../supabase/migrations/20261229120000_venture_pool_offsets.sql', import.meta.url), 'utf8')).replace(/\r/g, '')
await db.exec(migration)
await db.exec(migration)

const as = async (who, role = 'authenticated') => {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ?? ''])
  await db.exec(`set role ${role}`)
}
const code = async text => { try { await db.query(text); return null } catch (e) { return e.code } }
const said = async () => (await db.query('select venture_pool_offsets() said')).rows[0].said

await as(SELLER)
check(await code('select venture_pool_offsets()'), '42501', 'another page’s reader is refused')
await as(null)
check(await code('select venture_pool_offsets()'), '42501', 'so is nobody')
await as(null, 'anon')
check(await code('select venture_pool_offsets()'), '42501', 'the publishable key alone may not run it')
await as(READER)
check(await code('select 1 from dept_pools'), '42501', 'the pools themselves stay closed')
await db.exec('begin read only')
const rows = await said()
await db.exec('commit')
check(rows.map(r => [r.transaction_type, r.amount, r.co_saving]), [['np_in', 4195.28, true], ['np_in', 4442.12, false], ['inter_billing_out', 400, false]], 'Venture Office’s rows alone, by day, the 5% told apart')
await as(TREASURY)
check((await said()).length, 3, 'Treasury reads it too')
await db.exec('reset role')
await db.exec('delete from dept_pools')
await as(READER)
check(await said(), [], 'nothing yet is an empty list')

console.log(`venture pool offsets: ${checks} checks passed`)
