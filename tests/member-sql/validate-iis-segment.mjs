// Whose an entry of interest in suspense is, 20261230100000 (2026-12-30), run VERBATIM on a local PostgreSQL behind the
// ledger's own trigger: the month-end run and a fund contra are treasury (Venture), the rest as before. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

await db.exec(`
  create type gl_segment as enum ('unallocated', 'corporate', 'treasury', 'hr', 'director_office', 'director');
  create table journal_entries (entry_no text primary key, reference_type text, reference_id uuid, segment gl_segment not null default 'unallocated');
  create function journal_entries_set_segment() returns trigger language plpgsql as $$
  begin
    if new.segment = 'unallocated' then new.segment := derive_journal_segment(new.reference_type, new.reference_id); end if;
    return new;
  end $$;
  insert into journal_entries values
    ('JE-202611-1254', 'iis_catchup', null, 'unallocated'),
    ('JE-202606-0251', 'iis_catchup', null, 'unallocated'),
    ('JE-202610-1521', 'manual_jv', null, 'unallocated');
`)
const migration = (await readFile(new URL('../../supabase/migrations/20261230100000_interest_in_suspense_is_ventures.sql', import.meta.url), 'utf8')).replace(/\r/g, '')
await db.exec(migration)
await db.exec(migration)
await db.exec('create trigger set_segment before insert on journal_entries for each row execute function journal_entries_set_segment()')

const segment = async no => (await db.query('select segment from journal_entries where entry_no = $1', [no])).rows[0].segment
check(await segment('JE-202611-1254'), 'treasury', 'the 750.13 is Venture’s')
check(await segment('JE-202606-0251'), 'unallocated', 'the audited year’s entry stays as it was')
check(await segment('JE-202610-1521'), 'unallocated', 'so does a journal voucher')

for (const [type, given, want] of [
  ['iis_month', 'unallocated', 'treasury'],
  ['iis_catchup', 'unallocated', 'treasury'],
  ['fund_contra', 'unallocated', 'treasury'],
  ['repayment', 'unallocated', 'treasury'],
  ['dept_transfer', 'unallocated', 'hr'],
  ['depreciation', 'unallocated', 'unallocated'],
  ['iis_month', 'corporate', 'corporate'],
]) {
  const no = `T-${type}-${given}`
  await db.query('insert into journal_entries values ($1, $2, null, $3)', [no, type, given])
  check(await segment(no), want, `${type}, given ${given}`)
}

console.log(`interest in suspense's segment: ${checks} checks passed`)
