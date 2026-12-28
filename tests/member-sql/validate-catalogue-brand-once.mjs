// Local PostgreSQL regression for 20261228170000 (2026-12-28 — the user: "页面的速度要加快"): member_catalogue works out a
// brand once a category + branding instead of once a product. Production's body (md5-checked) over stand-ins for the
// tables it reads, the migration verbatim twice: every answer is the one it gave before. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../../supabase/migrations/', import.meta.url)
const text = async url => (await readFile(url, 'utf8')).replace(/\r\n/g, '\n')
const migration = name => text(new URL(`${name}.sql`, migrations))

let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}

const CATALOGUE = 'public.member_catalogue(text[], uuid[], boolean, integer)'
const SOFA = '45b37e53-355c-402d-8524-1b4589da7bed'
const FRAME = '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;

  -- What member_catalogue reads, with production's column types (validate-sofa-combos-price-2.mjs).
  CREATE TABLE public.comm_brands(code text, name text, is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.erp_product_models(erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 1, model_code text,
    name text, category text, branding text, removed_at timestamptz, allowed_options jsonb NOT NULL DEFAULT '{}');
  CREATE TABLE public.erp_products(vp_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), erp_id text UNIQUE, erp_company_id bigint NOT NULL DEFAULT 1,
    item_code text, category text, base_model text, module_code text, size_code text, size_label text, fabric_color text,
    model_erp_id uuid, branding text, description text, removed_at timestamptz, active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.catalogue_skus(erp_product_id text PRIMARY KEY, offered boolean NOT NULL DEFAULT false, price numeric,
    price_grid jsonb, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.catalogue_models(erp_model_id uuid PRIMARY KEY REFERENCES public.erp_product_models(erp_id),
    offered boolean NOT NULL DEFAULT false, enabled jsonb NOT NULL DEFAULT '{}'::jsonb, gift boolean, calc_category text,
    brand_code text, updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.erp_maintenance_options(erp_company_id bigint NOT NULL DEFAULT 1, pool text, value text, sort_order integer NOT NULL DEFAULT 0,
    removed_at timestamptz, active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.catalogue_option_prices(erp_company_id bigint NOT NULL DEFAULT 1, pool text, value text, price numeric,
    by_quantity boolean NOT NULL DEFAULT false);
  CREATE TABLE public.catalogue_combos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), erp_company_id bigint NOT NULL DEFAULT 1,
    erp_id text, base_model text NOT NULL, modules jsonb NOT NULL, slots_key text NOT NULL, tier text NOT NULL, label text NOT NULL,
    heights text[] NOT NULL DEFAULT '{}', effective_from date NOT NULL, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz);
  CREATE VIEW public.catalogue_live_combos AS
    SELECT ('portal:'::text || (id)::text) AS erp_id, erp_company_id, base_model, modules, slots_key, tier, label,
           effective_from, created_at AS erp_created_at, true AS portal
      FROM public.catalogue_combos pc WHERE (removed_at IS NULL);
  CREATE TABLE public.catalogue_combo_prices(erp_company_id bigint NOT NULL DEFAULT 1, base_model text NOT NULL, slots_key text NOT NULL,
    tier text NOT NULL DEFAULT '', price_by_height jsonb NOT NULL DEFAULT '{}', updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());

  -- What the costing's combo pass reads and writes of a bill (20261021230200 is loaded over it).
  CREATE TABLE public.sales_orders(id uuid PRIMARY KEY, erp_company_id bigint, order_no text NOT NULL, order_date date);
  CREATE TABLE public.sales_order_lines(id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.sales_orders(id), line_no integer NOT NULL,
    product_code text NOT NULL, qty numeric NOT NULL, list_cost_amount numeric, cost_amount numeric, cost_source text, cost_detail jsonb);

  -- The upgrades as 20261030020000 keeps them (the columns this reads).
  CREATE TABLE public.catalogue_fabric_upgrades(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), erp_company_id bigint NOT NULL DEFAULT 1,
    category text NOT NULL CHECK (category IN ('SOFA', 'BEDFRAME')), name text NOT NULL, price numeric(15,2) NOT NULL CHECK (price > 0));
`)

/** The last CREATE of a function in a migration, whole. */
function lastFunction(sql, name) {
  const re = new RegExp(String.raw`create (?:or replace )?function (?:public\.)?` + name + String.raw`\s*\([\s\S]*?\bas\s+(\$\w*\$)`, 'gi')
  let m, found = null
  while ((m = re.exec(sql))) found = sql.slice(m.index, sql.indexOf(m[1], m.index + m[0].length) + m[1].length) + ';'
  assert(found, `no CREATE FUNCTION ${name}`)
  return found
}

// ── The Quote's catalogue, as production runs it (validate-sofa-combos-price-2.mjs) ──
const snapshot = await text(new URL('./sofa-model-names-production.sql', import.meta.url))
await db.exec(`SET check_function_bodies = off; ${snapshot} RESET check_function_bodies;`)
await db.exec(`REVOKE ALL ON FUNCTION ${CATALOGUE} FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ${CATALOGUE} TO service_role;`)
for (const name of ['20261019140000_sofa_model_names', '20261019160000_sofa_model_names_in_capitals', '20261020000000_quote_names_a_sofa_by_its_name']) {
  await db.exec(await migration(name))
}
const m030 = await migration('20260924030000_catalogue_costs_the_margin')
const m040 = await migration('20261008040000_combo_exact_match')
for (const f of ['catalogue_height_key', 'catalogue_sku_for_code', 'catalogue_match_slots', 'catalogue_grid_price', 'catalogue_unit_price']) {
  await db.exec(lastFunction(m030, f))
}
await db.exec(lastFunction(m040, 'catalogue_combos_collide'))
await db.exec(lastFunction(m040, 'catalogue_apply_combos').replace(/\bcurrent_date\b/gi, "(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date"))
for (const name of ['20261021220000_combo_modules_ignore_case', '20261021230000_combo_tier_falls_back', '20261021230200_grid_zero_is_no_price']) {
  await db.exec(await migration(name))
}
const bodyMd5 = () => one(`SELECT md5(replace(prosrc, E'\\r', '')) FROM pg_proc WHERE oid = $1::regprocedure`, [CATALOGUE])
check(await bodyMd5(), '9819dad8f62bb13cd70471dc52df65ef', 'member_catalogue as production runs it on 2026-10-29')

// ── A sofa and a bed frame, each with one offered SKU and a charged option ──
await q(`INSERT INTO public.comm_brands(code, name) VALUES ('ZANOTTI', 'Zanotti')`)
await q(`INSERT INTO public.erp_product_models(erp_id, model_code, name, category, branding, allowed_options) VALUES
           ($1, '8030', 'SOFFIO', 'SOFA', 'ZANOTTI', '{}'), ($2, 'BF01', 'ARIA', 'BEDFRAME', NULL, '{}')`, [SOFA, FRAME])
await q(`INSERT INTO public.catalogue_models(erp_model_id, offered, enabled) VALUES
           ($1, true, '{"sizes": ["35"], "leg_heights": ["5\\""]}'), ($2, true, '{"divan_heights": ["12\\""]}')`, [SOFA, FRAME])
await q(`INSERT INTO public.erp_products(erp_id, item_code, category, base_model, module_code, model_erp_id, branding) VALUES
           ('mfg-1na', '8030-1NA', 'SOFA', '8030', '1NA', $1, 'ZANOTTI'), ('mfg-bf', 'BF01-(K)', 'BEDFRAME', 'BF01', NULL, $2, NULL)`, [SOFA, FRAME])
await q(`INSERT INTO public.catalogue_skus(erp_product_id, offered, price, price_grid) VALUES
           ('mfg-1na', true, NULL, '[{"tier": "PRICE_2", "price": 900, "height": "35"}]'), ('mfg-bf', true, 700, NULL)`)
await q(`INSERT INTO public.erp_maintenance_options(pool, value) VALUES ('sofa_sizes', '35'), ('sofa_leg_heights', '5"'), ('bedframe_divan_heights', '12"')`)
await q(`INSERT INTO public.catalogue_option_prices(pool, value, price) VALUES ('sofa_leg_heights', '5"', 200), ('bedframe_divan_heights', '12"', 100)`)
await q(`INSERT INTO public.catalogue_fabric_upgrades(category, name, price) VALUES
           ('SOFA', 'Leather', 500), ('SOFA', 'Upgrade fabric', 200), ('BEDFRAME', 'Upgrade fabric', 150)`)


await db.exec(await migration('20261030030000_quote_fabric_upgrades'))
check(await bodyMd5(), '6476f6f1fe5d51e13304562780b11d60', 'member_catalogue as production runs it on 2026-12-28')

// More to tell apart: a brand on the model, on the SKU alone, on neither, in capitals or not, a rider, a mattress.
const MATT = '6d7e8f9a-0b1c-4d2e-8f3a-4b5c6d7e8f90', BARE = '7e8f9a0b-1c2d-4e3f-8a4b-5c6d7e8f9a01'
await q(`INSERT INTO public.comm_brands(code, name) VALUES ('AKEMI', 'Akemi')`)
await q(`INSERT INTO public.erp_product_models(erp_id, model_code, name, category, branding) VALUES
           ($1, 'APEX', 'APEX', 'MATTRESS', 'AKEMI'), ($2, 'NOBRAND', 'NOBRAND', 'MATTRESS', NULL)`, [MATT, BARE])
await q(`INSERT INTO public.catalogue_models(erp_model_id, offered) VALUES ($1, true), ($2, true)`, [MATT, BARE])
await q(`INSERT INTO public.erp_products(erp_id, item_code, category, size_code, model_erp_id, branding) VALUES
           ('m1', 'APEX (K)', 'MATTRESS', 'K', $1, 'AKEMI'), ('m2', 'APEX (Q)', 'MATTRESS', 'Q', $1, NULL),
           ('m3', 'NOBRAND (K)', 'MATTRESS', 'K', $2, 'zanotti'), ('m4', 'NOBRAND (Q)', 'MATTRESS', 'Q', $2, NULL),
           ('a1', 'PILLOW', 'ACCESSORY', NULL, NULL, 'AKEMI'), ('a2', 'LOOSE', 'MATTRESS', NULL, NULL, 'AKEMI')`, [MATT, BARE])
await q(`INSERT INTO public.catalogue_skus(erp_product_id, offered, price) SELECT v, true, 100 FROM unnest(ARRAY['m1','m2','m3','m4','a1','a2']) v`)

const asked = []
for (const brands of [['ZANOTTI'], ['AKEMI'], ['ZANOTTI', 'AKEMI'], ['NONE'], []]) for (const priced of [false, true]) asked.push([brands, null, priced, 0])
const some = await one(`SELECT array_agg(vp_id) FROM public.erp_products WHERE erp_id IN ('m1', 'm3')`)
asked.push([['ZANOTTI', 'AKEMI'], some, true, 20])
const answers = async () => { const out = []; for (const a of asked) out.push(await one('SELECT public.member_catalogue($1, $2, $3, $4)', a)); return out }
const before = await answers()
check(before[5].products.some(p => p.brand === 'AKEMI') && before[5].products.some(p => p.brand === 'ZANOTTI') && before[5].products.some(p => p.brand === null), true,
  'the products under test carry two brands and none')

const file = await migration('20261228170000_catalogue_brand_once_a_kind')
await db.exec(file)
await db.exec(file)
check(await bodyMd5(), '68d1263cbee2d96e0741ded7f93fb13c', 'what landed is what was tested on production')
const after = await answers()
asked.forEach((a, i) => check(after[i], before[i], `the same answer: ${JSON.stringify(a)}`))
check(await one(`SELECT has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE')`, [CATALOGUE]), false, 'still not a signed-in member\'s')
check(await one(`SELECT has_function_privilege('service_role', $1::regprocedure, 'EXECUTE')`, [CATALOGUE]), true, 'still the service role\'s')

// A body changed since is refused, and left as it is.
await db.exec((await one(`SELECT pg_get_functiondef($1::regprocedure)`, [CATALOGUE])).replace('BEGIN', 'BEGIN\n    -- changed'))
await assert.rejects(db.exec(file), /not the body this migration was written against/)
checks++
console.log(`catalogue brand once a kind: ${checks} checks passed`)
