// Local PostgreSQL regression for 20261224170000 (2026-12-23 — the Working Buddies in place of My Space's pet). Marketing's
// migrations up to the lobby run; then this one, twice. What is under test: who may call what; the work the buddies see
// (the team's stages finished in seven days, one's own open ones); a choice — what it may hold, what is refused; a snack
// eaten, once, the latest three hundred; the lobby and a visit — which buddies, never a birthday. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migrations = new URL('../../supabase/migrations/', import.meta.url)
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
async function peek(sql, params = []) {
  const [{ cu, su }] = await q('SELECT current_user AS cu, session_user AS su')
  await db.exec('RESET ROLE')
  try {
    return await q(sql, params)
  } finally {
    if (cu !== su) await db.exec(`SET ROLE ${cu}`)
  }
}
const peek1 = async (sql, params = []) => Object.values((await peek(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (sql, params, pattern, what) => {
  await assert.rejects(q(sql, params), err => pattern.test(String(err.message)), what)
  checks++
}
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

const VIEW = ['marketing.view']
const STAFF = ['marketing.view', 'marketing.edit']
const MANAGER = ['marketing.view', 'marketing.create', 'marketing.edit', 'marketing.approve', 'marketing.manage']
const U = { josiah: id(1), mei: id(2), ali: id(3), lee: id(4), siti: id(5) }
const S = { josiah: id(11), mei: id(12), ali: id(13), lee: id(14), siti: id(15), kai: id(16) }

async function as(user, actions = [], role = 'authenticated') {
  await db.exec('RESET ROLE')
  await q(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false),
                  set_config('test.actions', $3, false), set_config('test.flags', '{}', false)`, [user ?? '', role ?? '', actions.join(',')])
  if (role) await db.exec(`SET ROLE ${role}`)
}
const asSystem = () => as(null, [], null)

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;
  CREATE SCHEMA storage;
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
    $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon, service_role;

  CREATE FUNCTION public.has_any_action(p_wants text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM unnest(p_wants) w WHERE w = ANY (string_to_array(current_setting('test.actions', true), ',')))
  $$;
  -- The other buckets' policy helpers (20261023150000 carries every storage.objects policy): none is under test here.
  CREATE FUNCTION public.test_flag(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.has_scope(p_scopes text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.has_perm(p_key text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.member_is_manager(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.member_is_revenue_account() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.crm_me() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
  CREATE FUNCTION public.crm_can_reply(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.crm_my_can() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
  CREATE FUNCTION public.guest_link_may_upload(p_code text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.hiring_file_in_use(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.hr_doc_file_unused(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.hr_doc_readable_by_hr(p text, p_owner text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.hr_file_readable_by_member(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.it_request_object_readable(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.it_request_object_removable(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.member_form_template_unused(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE TYPE public.payment_voucher_status AS ENUM ('draft', 'pending_approval', 'approved', 'paid');
  CREATE TABLE public.payment_vouchers (id uuid PRIMARY KEY, status public.payment_voucher_status NOT NULL);
  CREATE TABLE public.payment_attachments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), storage_path text NOT NULL);
  CREATE TABLE public.crm_contacts (id uuid PRIMARY KEY);
  CREATE TABLE public.member_requests (id uuid PRIMARY KEY, created_by uuid, status text, kind text);
  CREATE TABLE public.member_request_attachments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid, object_path text);
  -- Every policy on file_objects is weighed on each write, so the tables the others read are readable (as there).
  GRANT SELECT ON public.payment_vouchers, public.payment_attachments, public.crm_contacts, public.member_requests,
    public.member_request_attachments TO authenticated, anon;

  CREATE TABLE public.audit_registered(t text PRIMARY KEY, area text, reads text[], mode text, reason text);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all',
    p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_ignore text[] DEFAULT '{}', p_omit text[] DEFAULT '{}',
    p_diff boolean DEFAULT false, p_salary text[] DEFAULT '{}', p_nric text[] DEFAULT '{}', p_bank text[] DEFAULT '{}',
    p_needs text DEFAULT NULL, p_actor_column text DEFAULT NULL, p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
    INSERT INTO public.audit_registered VALUES (p_table, p_area, p_read, p_mode, p_reason)
      ON CONFLICT (t) DO UPDATE SET area = excluded.area, reads = excluded.reads, mode = excluded.mode, reason = excluded.reason
  $$;

  CREATE TABLE public.users(id uuid PRIMARY KEY, name text, email text, is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.companies(id uuid PRIMARY KEY, name text NOT NULL, short_code text, is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.departments(id uuid PRIMARY KEY, name text NOT NULL, segment_key text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.titles(id uuid PRIMARY KEY, name text NOT NULL, department_id uuid, is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.hr_staff_costs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_name text NOT NULL, first_name text,
    user_id uuid, title_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.att_holidays(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), day date NOT NULL, name text NOT NULL,
    kind text, states text, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.app_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id),
    kind text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '', ref_kind text NOT NULL, ref_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), read_at timestamptz, data jsonb);
  CREATE TABLE public.permission_page_tabs (page text NOT NULL, tab_id text NOT NULL, PRIMARY KEY (page, tab_id));

  INSERT INTO public.users (id, name, email) VALUES
    ('${U.josiah}', 'Sia Josiah', 'josiah@x.my'), ('${U.mei}', 'Mei', 'mei@x.my'), ('${U.ali}', 'Ali', 'ali@x.my'), ('${U.lee}', 'Lee', 'lee@x.my'), ('${U.siti}', 'Siti', 'siti@x.my');
  INSERT INTO public.companies (id, name, short_code, is_active) VALUES ('${id(101)}', 'Carres', 'CAR', true);
  INSERT INTO public.departments (id, name, segment_key) VALUES ('${id(201)}', 'Marketing', 'marketing'), ('${id(202)}', 'Finance', 'finance');
  INSERT INTO public.titles (id, name) VALUES ('${id(301)}', 'MARKETING MANAGER'), ('${id(302)}', 'VIDEOGRAPHER'), ('${id(303)}', 'GRAPHIC DESIGNER'),
    ('${id(304)}', 'ACCOUNTANT');
  INSERT INTO public.hr_staff_costs (id, employee_name, first_name, user_id, title_id, department_id, status) VALUES
    ('${S.josiah}', 'SIA JOSIAH', NULL, '${U.josiah}', '${id(301)}', '${id(201)}', 'active'),
    ('${S.mei}', 'MEI LING TAN', 'Mei', '${U.mei}', '${id(302)}', '${id(201)}', 'active'),
    ('${S.ali}', 'ALI HASSAN', 'Ali', '${U.ali}', '${id(303)}', '${id(201)}', 'active'),
    ('${S.lee}', 'LEE KOK WAI', 'Lee', '${U.lee}', '${id(304)}', '${id(202)}', 'active'),
    ('${S.siti}', 'SITI AMINAH', 'Siti', '${U.siti}', '${id(303)}', '${id(201)}', 'active'),
    ('${S.kai}', 'KAI MING', 'Kai', NULL, '${id(302)}', '${id(201)}', 'active');
`)

const sql = async name => (await readFile(new URL(name, migrations), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(await sql('20261023150000_file_storage_r2.sql'))
const MIGS = ['20261023214100_marketing_core.sql', '20261023234000_marketing_tasks.sql', '20261023235500_marketing_workflows.sql',
  '20261023235800_marketing_minutes.sql', '20261023235900_marketing_products.sql', '20261024001000_marketing_canvas.sql',
  '20261024002000_marketing_product_projects.sql', '20261024003000_marketing_pic_link.sql', '20261024004000_marketing_clients.sql',
  '20261024005000_marketing_subsidiary_page.sql', '20261024006000_marketing_project_log.sql', '20261024007000_marketing_library.sql',
  '20261024007100_marketing_library_bigger_uploads.sql', '20261024007200_marketing_brand_profiles.sql', '20261024007300_marketing_library_shares.sql',
  '20261024007400_marketing_task_library.sql', '20261024007500_marketing_spaces.sql', '20261024007600_marketing_space_private_photo.sql',
  '20261024007700_marketing_space_room_pet.sql', '20261025004000_marketing_library_answers.sql', '20261025004100_marketing_builder_deletes.sql',
  '20261025031000_marketing_groups_selangor.sql', '20261025032000_marketing_deliverables.sql', '20261025033000_marketing_pic_stages.sql',
  '20261025034000_marketing_two_pics.sql', '20261025035000_marketing_pic_both.sql', '20261025036000_marketing_replace_person.sql',
  '20261025037000_marketing_pet_levels.sql', '20261025038000_marketing_lobby_visit.sql']
for (const m of MIGS) await db.exec(await sql(m))
const refusesSys = async (sql, params, pattern, what) => {
  await assert.rejects(q(sql, params), err => pattern.test(String(err.message)), what)
  checks++
}

// ── A space before it (its pet kept as it was); then this one, twice ─────────────────────────────────────────
await asSystem()
await q(`INSERT INTO public.mkt_spaces (user_id, pet) VALUES ($1, '{"species":"cat","name":"Kopi","color":"original","onboarded":true}'::jsonb)`, [U.mei])
const mig = await sql('20261224170000_marketing_buddies.sql')
await db.exec(mig)
await db.exec(mig)

// ── Who may call what ─────────────────────────────────────────────────────────────
for (const fn of ['mkt_buddy()', 'mkt_buddy_save(jsonb)', 'mkt_lobby()', 'mkt_space_of(uuid)']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`),
    await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, true], `${fn}: signed in only`)
}
check(await peek1(`SELECT has_function_privilege('authenticated', 'public.mkt_buddies_shown(jsonb)', 'EXECUTE')`), false, 'the helper is the functions’ own')
await as(U.lee, [])
await refuses(`SELECT public.mkt_buddy()`, [], /Marketing is not open to your account/, 'one’s buddies: Marketing · View')
await refuses(`SELECT public.mkt_lobby()`, [], /Marketing is not open to your account/, 'the lobby: Marketing · View')
await as(U.mei, VIEW)
await refuses(`SELECT public.mkt_buddy_save('{"eat":"x"}'::jsonb)`, [], /not open to your account/, 'choosing and feeding: Marketing · Edit')

// ── The work: what the team finished in seven days, and one's own open stages ───────────────────────────
await asSystem()
const P = { a: id(501), b: id(502), c: id(503) }
await q(`INSERT INTO public.mkt_subsidiaries (id, code, name, company_id) VALUES ($1, 'CRR', 'Carres', $2) ON CONFLICT DO NOTHING`, [id(401), id(101)]).catch(() => undefined)
const sub = await one(`SELECT id FROM public.mkt_subsidiaries LIMIT 1`)
const project = (pid, track, title, status) => q(`INSERT INTO public.mkt_projects (id, track_id, kind, subsidiary_id, title, status) VALUES ($1, $2, 'quick', $3, $4, $5)`, [pid, track, sub, title, status])
await project(P.a, 'TSK-CAR-2612-001', 'Sofa reel', 'active')
await project(P.b, 'TSK-CAR-2612-002', 'Old poster', 'done')
await project(P.c, 'TSK-CAR-2612-003', 'Dropped', 'cancelled')
const stage = (pid, idx, name, owner, status, done) => q(`INSERT INTO public.mkt_stages (project_id, idx, name, dept, mode, owner_staff, sla, due_on, status, done_at)
  VALUES ($1, $2, $3, 'Marketing', 'person', $4, 2, '2026-12-24', $5, $6)`, [pid, idx, name, owner, status, done])
const DAY = 86400000
const ago = d => new Date(Date.now() - d * DAY).toISOString()
await stage(P.a, 0, 'Scripting', S.ali, 'done', ago(1))
await stage(P.a, 1, 'Edit', S.mei, 'todo', null)
await stage(P.a, 2, 'Posting', S.ali, 'planned', null)
await stage(P.b, 0, 'Design', S.mei, 'done', ago(9))
await stage(P.c, 0, 'Edit', S.mei, 'done', ago(1))
await stage(P.c, 1, 'Post', S.mei, 'todo', null)
await as(U.mei, VIEW)
let b = await one(`SELECT public.mkt_buddy()`)
check([b.set, b.fed, b.first], [{}, [], 'Mei'], 'nothing chosen yet: the page draws the tiger')
check(b.tasks.map(t => [t.p, t.i, t.stage, t.mine, !!t.doneAt, t.days, t.due, t.title]), [
  [P.a, 0, 'Scripting', false, true, 2, '2026-12-24', 'Sofa reel'], [P.a, 1, 'Edit', true, false, 2, '2026-12-24', 'Sofa reel']],
  'Ali’s finished yesterday, one’s own open — not nine days ago, not Ali’s to come, nothing of a cancelled project')

// ── The choice ────────────────────────────────────────────────────────────────────
const SET = { on: true, who: ['dog', 'pig'], talk: 'big', care: 'half', skip: ['eyes'], names: { dog: 'Milo' }, bday: '02-29' }
const save = patch => one(`SELECT public.mkt_buddy_save($1::jsonb)`, [JSON.stringify(patch)])
const no = (patch, re, what) => refuses(`SELECT public.mkt_buddy_save($1::jsonb)`, [JSON.stringify(patch)], re, what)
await as(U.mei, STAFF)
check(await save({ set: { ...SET, more: 1 } }), { set: SET, fed: [] }, 'kept as chosen — nothing it does not know')
await no({}, /Nothing to save/, 'nothing sent')
await no({ set: { ...SET, who: ['dog', 'pig', 'ox', 'rat'] } }, /up to three/, 'a fourth')
await no({ set: { ...SET, who: ['dog', 'dog'] } }, /up to three/, 'the same twice')
await no({ set: { ...SET, who: ['shrek'] } }, /up to three/, 'one that does not exist')
await no({ set: { ...SET, talk: 'loud' } }, /from the list/, 'a way of talking that does not exist')
await no({ set: { ...SET, talk: undefined } }, /from the list/, 'half a choice')
await no({ set: { ...SET, skip: ['nap'] } }, /remind/, 'a reminder that does not exist')
await no({ set: { ...SET, names: { dog: 'A very long name' } } }, /12 characters/, 'a long name')
await no({ set: { ...SET, names: { cat: 'Tom' } } }, /12 characters/, 'a name for none of them')
await no({ set: { ...SET, bday: '13-01' } }, /day and a month/, 'no such month')
check((await save({ set: { ...SET, bday: '' } })).set.bday, undefined, 'a birthday taken off')
await save({ set: SET })

// ── The snacks ────────────────────────────────────────────────────────────────────
const snack = `${P.a}:0`
check((await save({ eat: snack })).fed, [snack], 'eaten')
check((await save({ eat: snack })).fed, [snack], 'once')
check((await save({ eat: `${snack}:a` })).fed, [snack, `${snack}:a`], 'a shoot’s second one')
await no({ eat: 'cake' }, /not on the plate/, 'something else')
await asSystem()
await q(`UPDATE public.mkt_spaces SET fed = (SELECT jsonb_agg('k' || n) FROM generate_series(1, 300) n) WHERE user_id = $1`, [U.mei])
await as(U.mei, STAFF)
const many = (await save({ eat: snack })).fed
check([many.length, many[0], many[299]], [300, 'k2', snack], 'the latest three hundred')
check((await one(`SELECT public.mkt_buddy()`)).set, SET, 'the choice stays while something is eaten')
await as(U.ali, STAFF)
check([(await one(`SELECT public.mkt_buddy()`)).set, (await one(`SELECT public.mkt_buddy()`)).fed], [{}, []], 'somebody else’s are their own')

// ── The lobby and a visit ─────────────────────────────────────────────────────────
await as(U.ali, VIEW)
const lobby = await one(`SELECT public.mkt_lobby()`)
check(lobby.map(p => [p.first, p.buddy.who]), [['Ali', ['tiger']], ['Mei', ['dog', 'pig']], ['SIA', ['tiger']], ['Siti', ['tiger']]],
  'everybody on the roster with a login — not Kai (no login), not Lee (off the roster)')
check(lobby[1].buddy, { on: true, who: ['dog', 'pig'], names: { dog: 'Milo' } }, 'which and their names — never the birthday or the reminders')
let v = await one(`SELECT public.mkt_space_of($1)`, [S.mei])
check([v.buddy, v.space.pet.name, v.stats.trophyCount], [{ on: true, who: ['dog', 'pig'], names: { dog: 'Milo' } }, 'Kopi', 0], 'a visit: their buddies; the old pet is kept')
check((await one(`SELECT public.mkt_space_of($1)`, [S.siti])).buddy, { on: true, who: ['tiger'], names: {} }, 'never chosen: the tiger')
await as(U.mei, STAFF)
await save({ set: { ...SET, on: false } })
check((await one(`SELECT public.mkt_lobby()`)).map(p => p.first), ['Ali', 'SIA', 'Siti'], 'sent home: not in the lobby')
await save({ set: { ...SET, who: [] } })
check((await one(`SELECT public.mkt_lobby()`)).map(p => p.first), ['Ali', 'SIA', 'Siti'], 'none chosen: neither')

console.log(`marketing buddies: ${checks} checks passed`)
