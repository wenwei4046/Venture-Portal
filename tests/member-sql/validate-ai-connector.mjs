// The AI connector's catalogue, 20261224090000 (2026-12-24), run VERBATIM on a local PostgreSQL: who it answers, what it
// lists — and what the connector leans on for "read-only": inside a READ ONLY transaction, which is where PostgREST runs a
// GET, PostgreSQL refuses a write even from a SECURITY DEFINER function. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migration = await readFile(new URL('../../supabase/migrations/20261224090000_ai_connector_catalogue.sql', import.meta.url), 'utf8')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const code = async (sql) => { try { await db.exec(sql); return null } catch (e) { return e.code } finally { await db.exec('rollback') } }

await db.exec(`
  create role anon; create role authenticated;
  create table me (keys text[]); insert into me values ('{view_switch}');
  create function has_perm(p_key text) returns boolean language plpgsql stable security definer as $$ begin return (select p_key = any(keys) from me); end $$;
  create type loan_status as enum ('active', 'closed');
  create table loans (id int, principal numeric(15,2), status loan_status, dropped int); alter table loans drop column dropped;
  comment on table loans is 'Money lent';
  create table directors (id int, nric text);
  create table service_only (id int);
  grant select on loans to authenticated; grant select (id) on directors to authenticated;
  revoke all on service_only, me from public;
  create function read_it(p_from date, p_codes text[] default null) returns setof loans language sql stable as $$ select * from loans $$;
  create function write_it() returns void language plpgsql security definer as $$ begin insert into loans values (1, 1, 'active'); end $$;
  create function not_yours() returns int language sql stable as $$ select 1 $$; revoke all on function not_yours() from public;
  create function a_trigger() returns trigger language plpgsql stable as $$ begin return new; end $$;
`)
await db.exec(migration)
await db.exec(migration)

await db.exec('set role authenticated')
const all = (await db.query('select ai_connector_catalogue() c')).rows[0].c
check(all.tables, [
  { name: 'directors', about: null, columns: [{ name: 'id', type: 'integer' }] },
  { name: 'loans', about: 'Money lent', columns: [{ name: 'id', type: 'integer' }, { name: 'principal', type: 'numeric(15,2)' }, { name: 'status', type: 'loan_status' }] },
], 'the tables and columns a session may select, and no other')
check(all.functions.map((f) => f.name), ['ai_connector_catalogue', 'has_perm', 'read_it'], 'only functions a session may call that cannot write')
check(all.functions[2], {
  name: 'read_it', about: null, returns_rows: true,
  args: [{ name: 'p_from', type: 'date', required: true }, { name: 'p_codes', type: 'text[]', required: false }],
}, 'its arguments, in order, with which are required')
check(all.enums, { loan_status: ['active', 'closed'] }, 'the values of a status')

check(await code('begin read only; select write_it();'), '25006', 'a read-only transaction refuses a DEFINER write')
check(await code('begin; select write_it();'), null, 'which a normal one lets through')

await db.exec(`reset role; update me set keys = '{treasury}'; set role authenticated`)
check(await code('select ai_connector_catalogue()'), '42501', 'nobody without Ultimate full access')
await db.exec(`reset role; delete from me; set role authenticated`)
check(await code('select ai_connector_catalogue()'), '42501', 'nor an account whose answer is NULL')
await db.exec('reset role; set role anon')
check(await code('select ai_connector_catalogue()'), '42501', 'nor a stranger')

console.log(`AI connector: ${checks} checks passed`)
