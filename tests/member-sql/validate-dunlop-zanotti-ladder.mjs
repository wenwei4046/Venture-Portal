// Local PostgreSQL regression for 20261201143500 (2026-12-01 — Fair's margin ladder for Dunlopillo and Zanotti). The user:
// "30%-33% margin是100% commission。29.99%-27%是75% commission。26.99%-25%是50% commission。25% margin below是0%
// commission。(same go with zanotti as well)".
//
// Production's rows as they stood on 2026-12-01 go in — Fair's 26 bands (Akemi's and Ergotex's from 20261127140500,
// Dunlopillo's and Zanotti's still ≤ 27% × 0.5, ≤ 25% × 0.25, ≤ 24% × 0), IR's and DC's schemes with none — plus a closed
// Fair scheme of last year with a Dunlopillo ladder of its own. The migration then runs VERBATIM, twice. Checked: the six
// rows it changes, every other row as it was, the second run a no-op; and what it refuses (a ladder it does not expect, a
// brand or a scheme missing), each refusal changing nothing. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const MIGRATION = new URL('../../supabase/migrations/20261201143500_fair_dunlop_zanotti_ladder.sql', import.meta.url)
const migration = (await readFile(MIGRATION, 'utf8')).replace(/\r\n/g, '\n')

let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

const FAIR = id(1), IR = id(2), DC = id(3)
const FAIR_SCHEME = id(11), IR_SCHEME = id(12), DC_SCHEME = id(13), OLD_FAIR_SCHEME = id(14)
const B = { S2990: id(21), AKEMI: id(22), DUNLOP: id(23), ERGOTEX: id(24), ZANOTTI: id(25), OLD_DUNLOP: id(26) }

// [brand, band_key, label, kind, margin_pct, multiplier, incentive, sort] — production's rows on 2026-12-01.
const UPPER = (brand, standardKey, standardLabel, standardPct, standardSort, t1, t2) => [
  [brand, 'incentive_tier_2', 'Incentive Tier 2', 'incentive', t2, 1, 1500, 10],
  [brand, 'incentive_tier_1', 'Incentive Tier 1', 'incentive', t1, 1, 1000, 20],
  [brand, standardKey, standardLabel, 'reference', standardPct, 1, 0, standardSort],
]
const AKEMI_LADDER = brand => [
  ...UPPER(brand, 'standard', 'Standard margin', 0.33, 30, 0.36, 0.43),
  [brand, 'below_tier_1', 'Below margin Tier 1', 'penalty', 0.3299, 0.75, 0, 50],
  [brand, 'below_tier_2', 'Below margin Tier 2', 'penalty', 0.2999, 0.5, 0, 60],
  [brand, 'below_tier_3', 'Below margin Tier 3', 'penalty', 0.2699, 0.25, 0, 70],
  [brand, 'below_tier_4', 'Below margin Tier 4', 'penalty', 0.2499, 0, 0, 80],
]
const OLD_LADDER = brand => [
  ...UPPER(brand, 'low', 'Standard Margin', 0.30, 40, 0.33, 0.36),
  [brand, 'below_tier_1', 'Below margin Tier 1', 'penalty', 0.27, 0.5, 0, 50],
  [brand, 'below_tier_2', 'Below margin Tier 2', 'penalty', 0.25, 0.25, 0, 60],
  [brand, 'below_tier_3', 'Below margin Tier 3', 'penalty', 0.24, 0, 0, 70],
]
const SCHEME_OF = { [B.OLD_DUNLOP]: OLD_FAIR_SCHEME }

async function production({ withoutZanotti = false, withoutFairScheme = false, rows = null } = {}) {
  const db = new PGlite()
  await db.exec(`
    CREATE TYPE public.comm_margin_band_kind AS ENUM ('incentive', 'reference', 'penalty');
    CREATE TABLE public.comm_sub_departments(id uuid PRIMARY KEY, name text NOT NULL, code text);
    CREATE TABLE public.comm_schemes(id uuid PRIMARY KEY, sub_department_id uuid NOT NULL REFERENCES public.comm_sub_departments (id),
      is_active boolean NOT NULL DEFAULT true, effective_from date NOT NULL, effective_to date);
    CREATE TABLE public.comm_brands(id uuid PRIMARY KEY, scheme_id uuid NOT NULL REFERENCES public.comm_schemes (id) ON DELETE CASCADE,
      code text NOT NULL, own_scheme boolean NOT NULL DEFAULT false, CONSTRAINT uq_comm_brand_code UNIQUE (scheme_id, code));
    CREATE TABLE public.comm_margin_bands(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      scheme_id uuid NOT NULL REFERENCES public.comm_schemes (id) ON DELETE CASCADE,
      brand_id uuid NOT NULL REFERENCES public.comm_brands (id) ON DELETE CASCADE,
      band_key text NOT NULL, label text NOT NULL, kind public.comm_margin_band_kind NOT NULL,
      margin_pct numeric(9,6) NOT NULL, commission_multiplier numeric(9,6) NOT NULL DEFAULT 1,
      monthly_incentive numeric(15,2) NOT NULL DEFAULT 0, sort_order integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT margin_pct_sane CHECK (margin_pct >= -1 AND margin_pct <= 1),
      CONSTRAINT multiplier_sane CHECK (commission_multiplier >= 0 AND commission_multiplier <= 1),
      CONSTRAINT incentive_non_negative CHECK (monthly_incentive >= 0),
      CONSTRAINT uq_comm_margin_band UNIQUE (brand_id, band_key));

    INSERT INTO public.comm_sub_departments VALUES ('${FAIR}', 'Fair', 'FAIR'), ('${IR}', 'IR', NULL), ('${DC}', 'DC', 'DC');
    INSERT INTO public.comm_schemes VALUES
      ('${FAIR_SCHEME}', '${FAIR}', ${withoutFairScheme ? 'false' : 'true'}, '2026-01-01', NULL),
      ('${IR_SCHEME}', '${IR}', true, '2026-09-01', NULL),
      ('${DC_SCHEME}', '${DC}', true, '2026-11-01', NULL),
      ('${OLD_FAIR_SCHEME}', '${FAIR}', false, '2025-01-01', '2025-12-31');
    INSERT INTO public.comm_brands (id, scheme_id, code, own_scheme) VALUES
      ('${B.S2990}', '${FAIR_SCHEME}', '2990S', true), ('${B.AKEMI}', '${FAIR_SCHEME}', 'AKEMI', false),
      ('${B.DUNLOP}', '${FAIR_SCHEME}', 'DUNLOP', false), ('${B.ERGOTEX}', '${FAIR_SCHEME}', 'ERGOTEX', false),
      ${withoutZanotti ? '' : `('${B.ZANOTTI}', '${FAIR_SCHEME}', 'ZANOTTI', false),`}
      ('${B.OLD_DUNLOP}', '${OLD_FAIR_SCHEME}', 'DUNLOP', false);
  `)
  const all = rows ?? [
    ...AKEMI_LADDER(B.AKEMI), ...OLD_LADDER(B.DUNLOP), ...AKEMI_LADDER(B.ERGOTEX), ...OLD_LADDER(B.ZANOTTI), ...OLD_LADDER(B.OLD_DUNLOP),
  ]
  for (const [brand, key, label, kind, pct, mult, incentive, sort] of all) {
    if (withoutZanotti && brand === B.ZANOTTI) continue
    await db.query(
      `INSERT INTO public.comm_margin_bands (scheme_id, brand_id, band_key, label, kind, margin_pct, commission_multiplier,
                                             monthly_incentive, sort_order)
       VALUES ($1, $2, $3, $4, $5::public.comm_margin_band_kind, $6, $7, $8, $9)`,
      [SCHEME_OF[brand] ?? FAIR_SCHEME, brand, key, label, kind, pct, mult, incentive, sort])
  }
  return db
}

const snapshot = async db => (await db.query(`
  SELECT b.code || CASE WHEN b.scheme_id = '${OLD_FAIR_SCHEME}' THEN ' (2025)' ELSE '' END AS brand, mb.id, mb.band_key, mb.label,
         mb.kind::text AS kind, mb.margin_pct::text AS pct, mb.commission_multiplier::text AS mult,
         mb.monthly_incentive::text AS incentive, mb.sort_order
    FROM public.comm_margin_bands mb JOIN public.comm_brands b ON b.id = mb.brand_id
   ORDER BY 1, mb.sort_order, mb.band_key`)).rows
const penalties = (rows, brand) => rows.filter(r => r.brand === brand && r.kind === 'penalty')
  .map(r => [r.band_key, r.label, r.pct, r.mult, r.incentive, r.sort_order])
const refused = async (db, words, what) => {
  let got = null
  try { await db.exec(migration) } catch (e) { got = e }
  assert.ok(got, `${what}: was not refused`)
  check(String(got.message).includes(words), true, `${what} — says "${words}" (got "${got.message}")`)
}

// ── The migration on production's rows ──
{
  const db = await production()
  const before = await snapshot(db)
  check(before.length, 32, "production's 26 Fair bands and last year's six")
  await db.exec(migration)
  const after = await snapshot(db)

  const NEW = [
    ['below_tier_1', 'Below margin Tier 1', '0.299900', '0.750000', '0.00', 50],
    ['below_tier_2', 'Below margin Tier 2', '0.269900', '0.500000', '0.00', 60],
    ['below_tier_3', 'Below margin Tier 3', '0.249900', '0.000000', '0.00', 70],
  ]
  check(penalties(after, 'DUNLOP'), NEW, "Dunlopillo's ladder: ≤ 29.99% × 0.75, ≤ 26.99% × 0.5, ≤ 24.99% × 0")
  check(penalties(after, 'ZANOTTI'), NEW, "Zanotti's, the same")
  check(after.filter(r => r.brand === 'DUNLOP' || r.brand === 'ZANOTTI').filter(r => r.kind === 'penalty').map(r => r.id),
    before.filter(r => r.brand === 'DUNLOP' || r.brand === 'ZANOTTI').filter(r => r.kind === 'penalty').map(r => r.id),
    'the same rows, changed in place — none added, none taken away')

  const untouched = rows => rows.filter(r => !((r.brand === 'DUNLOP' || r.brand === 'ZANOTTI') && r.kind === 'penalty'))
  check(untouched(after), untouched(before), "every other row as it was — Akemi's, Ergotex's, the two brands' Standard Margin and incentives, last year's scheme")
  check(after.filter(r => r.brand === 'DUNLOP' && r.kind !== 'penalty').map(r => [r.label, r.pct]),
    [['Incentive Tier 2', '0.360000'], ['Incentive Tier 1', '0.330000'], ['Standard Margin', '0.300000']],
    '30% to 33% pays in full: Standard Margin at 30%, the first incentive at 33%')
  check(penalties(after, 'DUNLOP (2025)'), penalties(before, 'DUNLOP (2025)'), "a closed scheme's Dunlopillo is not Fair's ladder")

  await db.exec(migration)
  check(await snapshot(db), after, 'run twice: the second changes nothing')
  console.log(`  ✓ the migration on production's rows (${checks} checks)`)
}

// ── What it refuses — each refusal leaves every row as it was ──
{
  // A fourth penalty band somebody keyed on Rules: the migration does not lay its ladder over it.
  const extra = [...OLD_LADDER(B.DUNLOP), [B.DUNLOP, 'below_tier_4', 'Below margin Tier 4', 'penalty', 0.20, 0, 0, 80]]
  const db = await production({
    rows: [...AKEMI_LADDER(B.AKEMI), ...extra, ...AKEMI_LADDER(B.ERGOTEX), ...OLD_LADDER(B.ZANOTTI), ...OLD_LADDER(B.OLD_DUNLOP)],
  })
  const before = await snapshot(db)
  await refused(db, "DUNLOP's penalty bands are 29.99x0.75 26.99x0.50 24.99x0.00 20.00x0.00, not the ladder this migration sets",
    'a penalty band beyond the three')
  check(await snapshot(db), before, '… and nothing changed')
}
{
  // Zanotti's Standard Margin moved off 30%: the user's "30%-33% … 100%" would not hold. Dunlopillo, done first in the
  // loop, goes back with it — one statement.
  const moved = OLD_LADDER(B.ZANOTTI).map(r => r[1] === 'low' ? [...r.slice(0, 4), 0.28, ...r.slice(5)] : r)
  const db = await production({
    rows: [...AKEMI_LADDER(B.AKEMI), ...OLD_LADDER(B.DUNLOP), ...AKEMI_LADDER(B.ERGOTEX), ...moved, ...OLD_LADDER(B.OLD_DUNLOP)],
  })
  const before = await snapshot(db)
  await refused(db, "ZANOTTI's lowest band that pays in full is at 28.00%, not 30%", 'a Standard Margin not at 30%')
  check(await snapshot(db), before, "… and nothing changed, Dunlopillo's rows neither")
}
{
  const db = await production({ withoutZanotti: true })
  const before = await snapshot(db)
  await refused(db, 'Fair has no brand ZANOTTI', 'a brand missing')
  check(await snapshot(db), before, '… and nothing changed')
}
{
  const db = await production({ withoutFairScheme: true })
  const before = await snapshot(db)
  await refused(db, 'Fair has no active commission scheme', "Fair's scheme not active")
  check(await snapshot(db), before, '… and nothing changed')
}

console.log(`validate-dunlop-zanotti-ladder: ${checks} checks passed`)
