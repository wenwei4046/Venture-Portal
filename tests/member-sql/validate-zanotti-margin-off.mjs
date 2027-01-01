// Local PostgreSQL regression for 20270101233000 + 20270101234500 (2027-01-01 — Zanotti's margin has not started: its
// three penalty bands go, then its two incentive tiers; "我不要影响其他 brand 的"). Fair's rows as production held them go
// in; each migration runs VERBATIM, twice. Checked: only Zanotti's rows of that kind go, and a ladder that is not the
// one expected is refused with nothing changed. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const sql = async f => (await readFile(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const PENALTY = await sql('20270101233000_zanotti_margin_penalty_off.sql')
const INCENTIVE = await sql('20270101234500_zanotti_margin_incentive_off.sql')
let checks = 0
const check = (a, b, what) => { assert.deepEqual(a, b, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

async function production() {
  const db = new PGlite()
  await db.exec(`
    CREATE TYPE public.comm_margin_band_kind AS ENUM ('incentive', 'reference', 'penalty');
    CREATE TABLE public.comm_sub_departments(id uuid PRIMARY KEY, name text, code text);
    CREATE TABLE public.comm_schemes(id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean, effective_from date, effective_to date);
    CREATE TABLE public.comm_brands(id uuid PRIMARY KEY, scheme_id uuid, code text);
    CREATE TABLE public.comm_margin_bands(scheme_id uuid, brand_id uuid, band_key text, kind public.comm_margin_band_kind,
      margin_pct numeric(9,6), commission_multiplier numeric(9,6), monthly_incentive numeric(15,2), UNIQUE (brand_id, band_key));
    INSERT INTO comm_sub_departments VALUES ('${id(1)}', 'Fair', 'FAIR');
    INSERT INTO comm_schemes VALUES ('${id(11)}', '${id(1)}', true, '2026-01-01', NULL), ('${id(12)}', '${id(1)}', false, '2025-01-01', '2025-12-31');
    INSERT INTO comm_brands VALUES ('${id(21)}', '${id(11)}', 'AKEMI'), ('${id(22)}', '${id(11)}', 'DUNLOP'), ('${id(23)}', '${id(11)}', 'ZANOTTI'), ('${id(24)}', '${id(12)}', 'ZANOTTI');
    INSERT INTO comm_margin_bands SELECT b.scheme_id, b.id, v.* FROM comm_brands b CROSS JOIN (VALUES
      ('incentive_tier_2', 'incentive'::public.comm_margin_band_kind, 0.36, 1, 1500), ('incentive_tier_1', 'incentive', 0.33, 1, 1000), ('low', 'reference', 0.30, 1, 0),
      ('below_tier_1', 'penalty', 0.2999, 0.75, 0), ('below_tier_2', 'penalty', 0.2699, 0.5, 0), ('below_tier_3', 'penalty', 0.2499, 0, 0)) v;`)
  return db
}
const rows = async db => (await db.query('SELECT brand_id, band_key, margin_pct::text pct, commission_multiplier::text mult, monthly_incentive::text inc FROM comm_margin_bands ORDER BY 1, 2')).rows
const Z = id(23)
{
  const db = await production(), before = await rows(db)
  await db.exec(PENALTY)
  const one = await rows(db)
  check(one, before.filter(r => !(r.brand_id === Z && r.band_key.startsWith('below_'))), "only Zanotti's three penalty bands go")
  await db.exec(PENALTY)
  check(await rows(db), one, 'run twice: nothing more')
  await db.exec(INCENTIVE)
  const two = await rows(db)
  check(two, before.filter(r => r.brand_id !== Z || r.band_key === 'low'), 'then its two incentives; the Standard Margin stays, every other brand as it was')
  await db.exec(INCENTIVE)
  check(await rows(db), two, 'run twice: nothing more')
}
for (const [migration, key, words] of [[PENALTY, 'below_tier_1', 'penalty bands are'], [INCENTIVE, 'incentive_tier_1', 'incentive bands are']]) {
  const db = await production()
  await db.exec(`UPDATE comm_margin_bands SET margin_pct = 0.28 WHERE brand_id = '${Z}' AND band_key = '${key}'`)
  const before = await rows(db)
  let said = ''
  try { await db.exec(migration) } catch (e) { said = String(e.message) }
  check(said.includes(words), true, `a ladder somebody changed is refused (${said})`)
  check(await rows(db), before, '… and nothing changed')
}
console.log(`validate-zanotti-margin-off: ${checks} checks passed`)
