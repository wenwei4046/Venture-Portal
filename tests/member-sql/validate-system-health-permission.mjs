// Local PostgreSQL regression for 20270103020000 and 20270103030000 (2027-01-02 — System Health: first "先只开给我", then "有 access full
// access 的人全部开"). Production's own permission readers run here (current-caller-production.sql), the tables stand in with
// production's shape, and both migrations run VERBATIM, twice. Under test: the first gives the page to nobody, and a person's own tick
// opens it to that account alone; the second opens it to both full-access templates and to the Principal's login with no title, moves
// their version once, and gives it to nobody else; the key is no domain's, so no row policy opens by it. No live I/O.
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
    CREATE TABLE public.permission_templates(id uuid PRIMARY KEY, key text UNIQUE, base_role public.user_role, version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.titles(id uuid PRIMARY KEY, template_id uuid);
    CREATE TABLE public.hr_staff_costs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title_id uuid, status text DEFAULT 'active');
    CREATE TABLE public.permission_template_grants(template_id uuid, function_key text, action text, scope text, PRIMARY KEY (template_id, function_key, action));
    CREATE TABLE public.user_permission_cells(user_id uuid, function_key text, action text, scope text);
    CREATE TABLE public.permission_template_sensitive(template_id uuid, field text);
    CREATE TABLE public.user_permission_sensitive(user_id uuid, field text, granted boolean);
    CREATE TABLE public.title_permissions(title_id uuid, permission_key text);
    CREATE TABLE public.role_default_permissions(role public.user_role, permission_key text, PRIMARY KEY (role, permission_key));
    CREATE TABLE public.user_permissions(user_id uuid, permission_key text, granted boolean);
    CREATE TABLE public.permission_template_tabs(template_id uuid, tab_id text, action text, PRIMARY KEY (template_id, tab_id, action));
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
  const [ULTIMATE, FULL, OFFICE] = [id(1), id(2), id(3)]
  const [OWNER, DIRECTOR, SHARED, FULL_ONE, OFFICE_ONE, FINANCE] = [id(11), id(12), id(13), id(14), id(15), id(16)]
  for (const [t, key, kind] of [[ULTIMATE, 'ultimate', 'principal'], [FULL, 'full', 'principal'], [OFFICE, 'office', 'staff']]) {
    await q(`INSERT INTO permission_templates(id, key, base_role) VALUES ($1, $2, $3)`, [t, key, kind])
    await q(`INSERT INTO permission_template_grants VALUES ($1, 'settings', 'view', 'all')`, [t])
  }
  // The boxes of a template saved by boxes; Full access has never been, and is read off its cells.
  for (const t of [ULTIMATE, OFFICE]) await q(`INSERT INTO permission_template_tabs VALUES ($1, 'pri.settings', 'view')`, [t])
  for (const [n, [u, t, kind]] of [[OWNER, ULTIMATE, 'principal'], [DIRECTOR, ULTIMATE, 'principal'], [FULL_ONE, FULL, 'principal'], [OFFICE_ONE, OFFICE, 'staff']].entries()) {
    await q(`INSERT INTO users VALUES ($1, $2)`, [u, kind])
    await q('INSERT INTO titles VALUES ($1, $2)', [id(21 + n), t])
    await q('INSERT INTO hr_staff_costs(user_id, title_id) VALUES ($1, $2)', [u, id(21 + n)])
  }
  await q(`INSERT INTO users VALUES ($1, 'principal'), ($2, 'finance')`, [SHARED, FINANCE])

  const migration = await text('../../supabase/migrations/20270103020000_system_health_permission.sql')
  await db.exec(migration)
  const rows = async () => Promise.all(['permission_templates', 'permission_functions', 'permission_defs', 'permission_cell_keys', 'permission_key_actions', 'permission_page_tabs', 'permission_tab_cells', 'role_default_permissions', 'permission_template_grants', 'permission_template_tabs', 'user_permission_cells'].map(t => one(`SELECT coalesce(json_agg(x ORDER BY x::text), '[]') FROM ${t} x`)))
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

  // Then the owner opened it to everybody with full access.
  const before = await Promise.all([OFFICE_ONE, FINANCE].map(holds))
  const opened = await text('../../supabase/migrations/20270103030000_system_health_full_access.sql')
  await db.exec(opened)
  const then = await rows()
  await db.exec(opened)
  check(await rows(), then, 'a second run of the second changes nothing either, no version again')
  const OPEN = { key: true, action: 'all', settings: true }
  for (const [who, u] of Object.entries({ 'another with Ultimate full access': DIRECTOR, 'one with Full access · no view switching': FULL_ONE, 'the shared Principal login': SHARED })) {
    const { box, ...has } = await holds(u)
    check([has, box], [OPEN, false], `${who} holds the page now, and no tick of their own`)
  }
  check(await holds(OWNER), { key: true, action: 'all', box: true, settings: true }, 'the owner’s own tick stands')
  check(await Promise.all([OFFICE_ONE, FINANCE].map(holds)), before, 'nobody without full access moves')
  check(await q('SELECT key, version FROM permission_templates ORDER BY key'), [{ key: 'full', version: 2 }, { key: 'office', version: 1 }, { key: 'ultimate', version: 2 }], 'an editor open on either must read it again')
  check(await q(`SELECT template_id FROM permission_template_tabs WHERE tab_id = 'pri.system_health'`), [{ template_id: ULTIMATE }], 'its box goes where boxes are stored: of one read off its cells the others would close')
  console.log(`system health permission: ${checks} checks passed`)
} finally {
  await db.close()
}
