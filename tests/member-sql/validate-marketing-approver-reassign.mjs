// Local PostgreSQL regression for 20261220140000 (2026-12-20 — ⇄ Reassign an approval; the user: "不能 Reassign
// Approval"). Marketing's migrations through the anyone-approves one run, then this one, twice. Under test: who may call
// it; an approval waiting moves (the new approver told and deciding, the old one not); one planned moves; the rule and the
// other approvers stay; 'next' gives way to a person; what is refused. No live I/O.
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
const U = { josiah: id(1), mei: id(2), ali: id(3) }
const S = { josiah: id(11), mei: id(12), ali: id(13) }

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
  GRANT SELECT ON public.payment_vouchers, public.payment_attachments, public.crm_contacts, public.member_requests,
    public.member_request_attachments TO authenticated, anon;

  CREATE TABLE public.audit_registered(t text PRIMARY KEY, area text, reads text[], mode text, reason text, ignore text[], omit text[]);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all',
    p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_ignore text[] DEFAULT '{}', p_omit text[] DEFAULT '{}',
    p_diff boolean DEFAULT false, p_salary text[] DEFAULT '{}', p_nric text[] DEFAULT '{}', p_bank text[] DEFAULT '{}',
    p_needs text DEFAULT NULL, p_actor_column text DEFAULT NULL, p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
    INSERT INTO public.audit_registered VALUES (p_table, p_area, p_read, p_mode, p_reason, p_ignore, p_omit)
      ON CONFLICT (t) DO UPDATE SET area = excluded.area, reads = excluded.reads, mode = excluded.mode, reason = excluded.reason,
        ignore = excluded.ignore, omit = excluded.omit
  $$;

  CREATE TABLE public.users(id uuid PRIMARY KEY, name text, email text, is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.companies(id uuid PRIMARY KEY, name text NOT NULL, short_code text, is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.departments(id uuid PRIMARY KEY, name text NOT NULL, segment_key text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.permission_templates(id uuid PRIMARY KEY, name text NOT NULL, base_role text);
  CREATE TABLE public.permission_template_grants(template_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL);
  CREATE TABLE public.titles(id uuid PRIMARY KEY, name text NOT NULL, department_id uuid, is_active boolean NOT NULL DEFAULT true, template_id uuid);
  CREATE TABLE public.hr_staff_costs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_name text NOT NULL, first_name text,
    user_id uuid, title_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.att_holidays(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), day date NOT NULL, name text NOT NULL,
    kind text, states text, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.app_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id),
    kind text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '', ref_kind text NOT NULL, ref_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), read_at timestamptz, data jsonb);
  CREATE TABLE public.permission_page_tabs (page text NOT NULL, tab_id text NOT NULL, PRIMARY KEY (page, tab_id));

  INSERT INTO public.users (id, name, email) VALUES ('${U.josiah}', 'Sia Josiah', 'josiah@x.my'), ('${U.mei}', 'Mei', 'mei@x.my'), ('${U.ali}', 'Ali', 'ali@x.my');
  INSERT INTO public.companies (id, name, short_code, is_active) VALUES ('${id(101)}', 'Carres', 'CAR', true);
  INSERT INTO public.departments (id, name, segment_key) VALUES ('${id(201)}', 'Marketing', 'marketing');
  INSERT INTO public.titles (id, name) VALUES ('${id(301)}', 'MARKETING MANAGER'), ('${id(302)}', 'VIDEOGRAPHER'), ('${id(303)}', 'GRAPHIC DESIGNER');
  INSERT INTO public.hr_staff_costs (id, employee_name, first_name, user_id, title_id, department_id, status) VALUES
    ('${S.josiah}', 'SIA JOSIAH', NULL, '${U.josiah}', '${id(301)}', '${id(201)}', 'active'),
    ('${S.mei}', 'MEI LING TAN', 'Mei', '${U.mei}', '${id(302)}', '${id(201)}', 'active'),
    ('${S.ali}', 'ALI HASSAN', 'Ali', '${U.ali}', '${id(303)}', '${id(201)}', 'active');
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
  '20261025037000_marketing_pet_levels.sql', '20261025038000_marketing_lobby_visit.sql', '20261025039000_marketing_chat.sql',
  '20261025039500_marketing_chat_review.sql', '20261025101000_marketing_subtasks.sql', '20261025113000_marketing_stage_files.sql',
  '20261025121000_marketing_billing.sql', '20261025131000_marketing_product_runs.sql', '20261025141000_marketing_campaigns.sql',
  '20261025151000_marketing_task_dates.sql', '20261025161000_marketing_pic_calendar.sql', '20261025171000_marketing_log_corrections.sql',
  '20261025181000_marketing_product_pause.sql', '20261025191000_marketing_option_lists.sql', '20261025201000_marketing_opened_from.sql']
for (const m of MIGS) await db.exec(await sql(m))
for (const m of ['20261025211000_marketing_new_drafts.sql', '20261025221000_marketing_task_minutes.sql', '20261025231000_marketing_task_pic.sql',
  '20261025235000_marketing_task_pic_stage.sql', '20261113200000_marketing_wf_builder_v2.sql']) await db.exec(await sql(m))
await db.exec(await sql('20261113210000_marketing_wf_engine_v2.sql'))
const mig = await sql('20261114000000_marketing_approver_anyone.sql')
await asSystem()
await db.exec(mig)
const mine = await sql('20261220140000_marketing_approver_reassign.sql')
await db.exec(mine)
await db.exec(mine) // twice: nothing changes, nothing breaks


const may = async (role, fn) => peek1(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, `public.${fn}`])
const FN = 'mkt_approver_reassign(uuid, integer, integer, text, uuid, text)'
check([await may('anon', FN), await may('authenticated', FN)], [false, true], 'signed-in callers only')

// ── A quick task: stage 1 approved by whoever does stage 2 ─────────────────────────────────────────────────
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const CREATOR = ['marketing.view', 'marketing.create', 'marketing.edit']
const st = (name, who, appr = [], more = {}) => ({ name, dept: '', who, sla: 1, appr, form: [], ...more })
const CREATE = `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'Do it', $3::jsonb, NULL, NULL, NULL, NULL)`
const create = async (title, stages) => (await as(U.josiah, CREATOR), one(CREATE, [CAR, title, JSON.stringify(stages)]))
const stagesOf = pid => peek(`SELECT idx, status, appr, appr_idx, owner_staff FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx`, [pid])
const notices = user => peek(`SELECT title FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, id`, [user])
const fresh = async () => { await asSystem(); await db.exec('DELETE FROM public.app_notifications') }
const waitsOf = pid => peek1(`SELECT public.mkt_stage_waits(appr, appr_idx, appr_ok) FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [pid])
const submit = async (user, pid) => {
  await as(user, STAFF)
  await one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [pid, JSON.stringify({ notes: 'done', vals: {} })])
  return one(`SELECT public.mkt_stage_submit($1)`, [pid])
}

const CALL = 'SELECT public.mkt_approver_reassign($1, $2, $3, $4, $5, $6)'
const BOSS = ['marketing.view', 'marketing.manage']
const boss = () => as(U.josiah, BOSS)

// ── An approval waiting now ──
const T = await create('Waiting', [st('Design', S.ali, [{ ids: [S.josiah], rule: 'any' }]), st('Post', S.ali)])
await submit(U.ali, T.id)
await fresh()
await as(U.mei, STAFF)
await refuses(CALL, [T.id, 0, 0, S.josiah, S.mei, null], /the manager's/, 'staff cannot')
await boss()
await refuses(CALL, [T.id, 0, 0, S.josiah, S.josiah, null], /approves Design already/, 'the same person')
await refuses(CALL, [T.id, 0, 0, S.josiah, id(99), null], /on Marketing's team/, 'off the roster')
await refuses(CALL, [T.id, 0, 0, S.ali, S.mei, null], /not on Design any more/, 'somebody not on the level')
await refuses(CALL, [T.id, 0, 1, S.josiah, S.mei, null], /not on Design any more/, 'no such level')
await refuses(CALL, [T.id, 0, 0, 'pic', S.mei, null], /their own link/, 'never the PIC')
await refuses(CALL, [T.id, 0, 0, S.josiah, S.mei, 'x'.repeat(301)], /at most 300/, 'a long reason')
await one(CALL, [T.id, 0, 0, S.josiah, S.mei, ' On  leave '])
check(await waitsOf(T.id), [S.mei], 'it waits for Mei now')
check((await notices(U.mei)).map(n => n.title), ['Design v1 waits for your approval'], 'Mei is told')
check((await peek(`SELECT from_to, reason, data FROM public.mkt_events WHERE project_id = $1 AND action = 'replaced'`, [T.id])),
  [{ from_to: 'SIA → Mei', reason: 'On leave', data: { role: 'appr', level: 1, swap: 'SIA → Mei' } }], 'the trail')
await as(U.josiah, MANAGER)
await refuses('SELECT public.mkt_stage_decide($1, true, NULL)', [T.id], /This approval is not yours/, 'no longer the one before')
await as(U.mei, STAFF)
await one('SELECT public.mkt_stage_decide($1, true, NULL)', [T.id])
check((await stagesOf(T.id))[0].status, 'done', 'Mei approves it')
await boss()
await refuses(CALL, [T.id, 0, 0, S.mei, S.josiah, null], /is done/, 'a done stage stays')

// ── Everyone must approve: one in already, the other moved; the rule kept ──
const A = await create('Both', [st('Design', S.ali, [{ ids: [S.josiah, S.mei], rule: 'all' }])])
await submit(U.ali, A.id)
await as(U.mei, STAFF)
await one('SELECT public.mkt_stage_decide($1, true, NULL)', [A.id])
await boss()
await refuses(CALL, [A.id, 0, 0, S.mei, S.ali, null], /is in already/, 'an approval given stays')
await refuses(CALL, [A.id, 0, 0, S.josiah, S.mei, null], /Mei approves Design already/, 'already on it')
await one(CALL, [A.id, 0, 0, S.josiah, S.ali, null])
check((await stagesOf(A.id))[0].appr, [{ ids: [S.ali, S.mei], rule: 'all' }], 'in place, the rule kept')
check(await waitsOf(A.id), [S.ali], 'only Ali is left')

// ── Before the stage is handed in; the next stage's person gives way to a person; a later level ──
const N = await create('Next', [st('Design', S.ali, [{ ids: ['next'], rule: 'any' }, { ids: [S.josiah], rule: 'any' }]), st('Post', S.mei)])
await fresh()
await boss()
await refuses(CALL, [N.id, 0, 0, 'next', S.josiah, null], /approves Design already/, 'on another level of the stage')
await one(CALL, [N.id, 0, 1, S.josiah, S.ali, null])
check((await notices(U.ali)).map(n => n.title), ['You approve Design'], 'told they are on the plan')
await one(CALL, [N.id, 0, 1, S.ali, S.mei, null])
await one(CALL, [N.id, 0, 0, 'next', S.josiah, null])
check((await stagesOf(N.id))[0].appr, [{ ids: [S.josiah], rule: 'any' }, { ids: [S.mei], rule: 'any' }], 'next gave way; level 2 moved')
await submit(U.ali, N.id)
check(await waitsOf(N.id), [S.josiah], 'handed in, it waits for the new approver')

console.log(`marketing approver reassign: ${checks} checks passed`)
