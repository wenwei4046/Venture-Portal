// Local PostgreSQL regression for 20270103020000 (2027-01-02 — System Health, a page for the owner first: "先只开给我"). Production's
// own permission readers run here (current-caller-production.sql), the tables stand in with production's shape, and the migration
// runs VERBATIM, twice. Under test: nobody is given the page by a title or by their kind, Ultimate full access and the shared
// Principal login included; the owner's own tick, as People › Permissions writes it, opens it to that account alone; a template's
// tick opens it to everybody of that title; the key is no domain's, so no row policy opens by it. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    CREATE TYPE public.user_role AS ENUM ('principal', 'finance', 'hr', 'dept_manager', 'revenue_member', 'staff');
    CREATE TABLE public.users(id uuid PRIMARY KEY, role public.user_role, is_active boolean NOT NULL DEFAULT true);
    CREATE TABLE public.permission_templates(id uuid PRIMARY KEY, base_role public.user_role);
    CREATE TABLE public.titles(id uuid PRIMARY KEY, template_id uuid);
    CREATE TABLE public.hr_staff_costs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title_id uuid, status text DEFAULT 'active');
    CREATE TABLE public.permission_template_grants(template_id uuid, function_key text, action text, scope text);
    CREATE TABLE public.user_permission_cells(user_id uuid, function_key text, action text, scope text);
    CREATE TABLE public.permission_template_sensitive(template_id uuid, field text);
    CREATE TABLE public.user_permission_sensitive(user_id uuid, field text, granted boolean);
    CREATE TABLE public.title_permissions(title_id uuid, permission_key text);
    CREATE TABLE public.role_default_permissions(role public.user_role, permission_key text);
    CREATE TABLE public.user_permissions(user_id uuid, permission_key text, granted boolean);
    CREATE TABLE public.permission_template_tabs(template_id uuid, tab_id text, action text);
    CREATE TABLE public.user_permission_tabs(user_id uuid, tab_id text, action text, granted boolean);
    -- As 20260901040000, 20261008120000, 20261008200000 and 20261011220000 made them.
    CREATE TABLE public.permission_functions(key text PRIMARY KEY, label text NOT NULL, section text NOT NULL CHECK (section IN ('Daily', 'People', 'Departments', 'Reports', 'Admin')),
      actions text[] NOT NULL CHECK (actions <@ ARRAY['view', 'create', 'edit', 'approve', 'void', 'export', 'manage'] AND 'view' = ANY (actions)),
      scopes text[] NOT NULL CHECK (scopes <@ ARRAY['own', 'dept', 'all'] AND cardinality(scopes) > 0), description text, sort_order integer NOT NULL);
    CREATE TABLE public.permission_defs(key text PRIMARY KEY, label text, section text, scope text NOT NULL, description text, sort_order integer);
    CREATE TABLE public.permission_cell_keys(function_key text REFERENCES public.permission_functions(key), action text, legacy_key text REFERENCES public.permission_defs(key), min_scope text, gate text, PRIMARY KEY (function_key, action, legacy_key));
    CREATE TABLE public.permission_key_actions(legacy_key text REFERENCES public.permission_defs(key), function_key text REFERENCES public.permission_functions(key), action text, PRIMARY KEY (legacy_key, function_key, action));
    CREATE TABLE public.permission_page_tabs(page text, tab_id text, PRIMARY KEY (page, tab_id));
    CREATE TABLE public.permission_tab_cells(tab_id text, action text, cell text, PRIMARY KEY (tab_id, action, cell));
    -- Lead View's own list, which the readers also ask: nobody is on it here.
    CREATE FUNCTION public.lead_team_has(p_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.lead_team_cells(p_user uuid) RETURNS TABLE(function_key text, action text) LANGUAGE sql STABLE AS $$ SELECT NULL::text, NULL::text WHERE false $$;
    CREATE FUNCTION public.lead_team_boxes(p_user uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '[]'::jsonb $$;
    INSERT INTO permission_functions VALUES ('settings', 'Settings', 'Admin', ARRAY['view', 'manage'], ARRAY['all'], NULL, 230);
    INSERT INTO permission_defs VALUES ('settings', 'Settings', 'Admin', 'admin', NULL, 230);
    INSERT INTO permission_cell_keys VALUES ('settings', 'view', 'settings', 'all', NULL);
    INSERT INTO permission_key_actions VALUES ('settings', 'settings', 'view'), ('settings', 'settings', 'manage');
    INSERT INTO role_default_permissions VALUES ('principal', 'settings');
  `)
  await db.exec(await text('current-caller-production.sql'))
  const ULTIMATE = id(1)
  const [OWNER, DIRECTOR, SHARED] = [id(11), id(12), id(13)]
  await q(`INSERT INTO permission_templates VALUES ($1, 'principal')`, [ULTIMATE])
  await q(`INSERT INTO permission_template_grants VALUES ($1, 'settings', 'view', 'all')`, [ULTIMATE])
  await q(`INSERT INTO permission_template_tabs VALUES ($1, 'pri.settings', 'view')`, [ULTIMATE])
  for (const [n, u] of [OWNER, DIRECTOR].entries()) {
    await q(`INSERT INTO users VALUES ($1, 'principal')`, [u])
    await q('INSERT INTO titles VALUES ($1, $2)', [id(21 + n), ULTIMATE])
    await q('INSERT INTO hr_staff_costs(user_id, title_id) VALUES ($1, $2)', [u, id(21 + n)])
  }
  await q(`INSERT INTO users VALUES ($1, 'principal')`, [SHARED])

  const migration = await text('../../supabase/migrations/20270103020000_system_health_permission.sql')
  await db.exec(migration)
  const rows = async () => Promise.all(['permission_functions', 'permission_defs', 'permission_cell_keys', 'permission_key_actions', 'permission_page_tabs', 'permission_tab_cells', 'role_default_permissions', 'permission_template_grants', 'permission_template_tabs', 'user_permission_cells'].map(t => one(`SELECT coalesce(json_agg(x ORDER BY x::text), '[]') FROM ${t} x`)))
  const once = await rows()
  await db.exec(migration)
  check(await rows(), once, 'a second run changes nothing')

  check((await q(`SELECT label, section, actions, scopes FROM permission_functions WHERE key = 'system_health'`))[0], { label: 'System Health', section: 'Admin', actions: ['view'], scopes: ['all'] }, 'a row of the matrix: View alone')
  check(await one(`SELECT scope FROM permission_defs WHERE key = 'system_health'`), 'none', 'the key is no domain’s: no row policy opens by it')

  const holds = async (u) => {
    await q(`SELECT set_config('test.uid', $1, false)`, [u])
    const [{ keys, actions, tabs }] = await q('SELECT public.current_permissions() AS keys, public.current_actions() AS actions, public.current_tabs() AS tabs')
    return { key: keys.includes('system_health'), action: actions['system_health.view'] ?? null, box: (tabs?.boxes ?? []).some(b => b.tab === 'pri.system_health' && b.action === 'view' && b.granted), settings: keys.includes('settings') }
  }
  const SHUT = { key: false, action: null, box: false, settings: true }
  for (const [who, u] of Object.entries({ 'the owner': OWNER, 'another with Ultimate full access': DIRECTOR, 'the shared Principal login': SHARED })) check(await holds(u), SHUT, `${who} is given nothing by the migration, and keeps the rest`)

  // The owner's own tick, as permission_user_tabs_set writes it: the box, and the cell it stands for.
  await q(`INSERT INTO user_permission_tabs VALUES ($1, 'pri.system_health', 'view', true)`, [OWNER])
  await q(`INSERT INTO user_permission_cells VALUES ($1, 'system_health', 'view', 'all')`, [OWNER])
  check(await holds(OWNER), { key: true, action: 'all', box: true, settings: true }, 'the owner’s tick opens it to the owner')
  for (const u of [DIRECTOR, SHARED]) check(await holds(u), SHUT, 'and to nobody else')

  // And the template's, once the owner gives it to a title.
  await q(`INSERT INTO permission_template_grants VALUES ($1, 'system_health', 'view', 'all')`, [ULTIMATE])
  check((await holds(DIRECTOR)).key, true, 'a template’s tick opens it to everybody of that title')
  check((await holds(SHARED)).key, false, 'not to an account with no title')
  console.log(`system health permission: ${checks} checks passed`)
} finally {
  await db.close()
}
