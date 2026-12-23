// Local PostgreSQL regression for 20261224100000 (2026-12-24 — a quick or recurring task starts from a published workflow
// template): the picker's templates, the task made naming its version with the overdue rule, finish and sections, a
// field's id / section / rows / columns kept, the runs of a series (opened now and later) the same, and who may.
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
await db.exec(await sql('20261220160000_marketing_quick_field_settings.sql'))
await db.exec(await sql('20261220200000_marketing_canvas_blocks.sql'))
const mine = await sql('20261224100000_marketing_task_from_template.sql')
await db.exec(mine)
await db.exec(mine) // twice: nothing changes, nothing breaks

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const PICK = 'SELECT public.mkt_workflow_picker()'
const MAKE = `SELECT public.mkt_task_from_template($1, $2, $3, $4, $5, 'social', 'Do it', $6::jsonb, $7::jsonb)`

// ── The picker ──
await as(U.josiah, MANAGER)
const cat = await one(`SELECT public.mkt_wf_category_add('Video', NULL)`)
check(await one(PICK), [], 'a draft is not offered')
const cols = [{ id: 'kw', name: 'Shot', type: 'Text', stage: 'sscript01', req: true, pic: true }, { id: 'kd', name: 'Done', type: 'Checkbox', stage: 'sshoot001', req: false, pic: false }]
const STAGES = [
  { sid: 'sscript01', name: 'Scripting', dept: 'social', who: { mode: 'assign', cands: [] }, sla: 2, appr: [{ ids: [S.josiah, S.mei], rule: 'all' }] },
  { sid: 'sshoot001', name: 'Shoot', dept: 'design', who: { mode: 'assign', cands: [S.ali] }, sla: 1, appr: [] },
  { sid: 'sedit0001', name: 'Edit', dept: 'design', who: { mode: 'assign', cands: [] }, sla: 3, appr: [{ ids: ['next'], rule: 'any' }] },
  { sid: 'spost0001', name: 'Post', dept: 'social', who: { mode: 'assign', cands: [] }, sla: 1, appr: [] }]
const CANVAS = { req: { pic: false }, sections: [
  { id: 'xscript', emoji: '📝', title: 'Script', stage: 'sscript01', req: false, pic: true, fields: [
    { id: 'fshots', label: 'Shots', type: 'Table', stage: 'sscript01', req: true, pic: true, cols, rows: [['Opening', ''], ['Sofa', '']] }] }] }
let rev = (await peek(`SELECT draft_rev FROM public.mkt_workflows WHERE id = $1`, [cat.id]))[0].draft_rev
const saved = await one(`SELECT public.mkt_workflow_save($1, $2, $3::jsonb)`, [cat.id, rev, JSON.stringify({ stages: STAGES, canvas: CANVAS,
  overdue: { days: 2, notify: ['doer'], action: 'remind', repeat: false }, finish: { notify: ['mm'], after: 'close', picText: 'Done!', celebration: 'confetti' } })])
await one(`SELECT public.mkt_workflow_publish($1, $2)`, [cat.id, saved.rev])
const picks = await one(PICK)
check(picks.map(p => [p.id, p.category, p.version, p.stages.map(s => s.name)]), [[cat.id, 'Video', 1, ['Scripting', 'Shoot', 'Edit', 'Post']]], 'the published one, at its version')

// ── A quick task from it ──
const field = { id: 'fshots', label: 'Shots', type: 'Table', section: 'xscript', sectionTitle: 'Script', req: true, pic: true, cols, rows: [['Opening', ''], ['Sofa', '']] }
const LINE = { id: 'n1', label: 'One take', type: 'Note', pic: false, block: { kind: 'callout', text: 'One take', body: '' } }
const sent = [
  { sid: 'sscript01', name: 'Scripting', dept: 'social', who: S.ali, sla: 2, appr: [{ ids: [S.josiah, S.mei], rule: 'all' }], form: [field] },
  { sid: 'sshoot001', name: 'Shoot', dept: 'design', who: S.ali, sla: 1, appr: [], form: [LINE] },
  { sid: 'sedit0001', name: 'Edit', dept: 'design', who: S.mei, sla: 3, appr: ['next'], form: [] },
  { sid: 'spost0001', name: 'Post', dept: 'social', who: S.mei, sla: 1, appr: [], form: [] }]
const args = (kind, title, recur = null, v = 1, stages = sent) => [cat.id, v, CAR, kind, title, JSON.stringify(stages), recur && JSON.stringify(recur)]
const t = await one(MAKE, args('quick', 'Sofa video'))
const proj = id => peek(`SELECT workflow_id, workflow_version, workflow_name, overdue, finish, canvas_def FROM public.mkt_projects WHERE id = $1`, [id]).then(r => r[0])
const p = await proj(t.id)
check([p.workflow_id, p.workflow_version, p.workflow_name], [cat.id, 1, 'Video · Standard'], 'the task names its template')
check([p.overdue.days, p.finish.picText, p.canvas_def.sections.map(x => x.title)], [2, 'Done!', ['Script']], 'its overdue rule, finish and sections')
const st = await peek(`SELECT name, appr, spec, sla FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx`, [t.id])
check(st.map(s => [s.name, s.sla, s.spec.sid]), [['Scripting', 2, 'sscript01'], ['Shoot', 1, 'sshoot001'], ['Edit', 3, 'sedit0001'], ['Post', 1, 'spost0001']], 'every stage, keyed')
check([st[0].appr, st[2].appr], [[{ ids: [S.josiah, S.mei], rule: 'all' }], [{ ids: ['next'], rule: 'any' }]], 'both must still approve')
check(st[0].spec.form, [field], 'the field whole: section, preset rows, each column’s stage')
check(st[1].spec.form, [LINE], 'a line of the page')
const page = await one(`SELECT public.mkt_project($1)`, [t.id])
check([page.project.wf, page.project.sections.map(s => s.id)], [{ category: 'Video', tname: 'Standard', version: 1 }, ['xscript']], 'the task page reads them')

// ── A recurring task: its series, the run open now, the runs opened later ──
const rule = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const r = await one(MAKE, args('recurring', 'Weekly video', { freq: 'daily', start: rule, endMode: 'count', count: 6 }))
const runs = await peek(`SELECT id, workflow_id, overdue ->> 'days' AS days FROM public.mkt_projects WHERE id = $1 OR series_id = $1`, [r.id])
check([runs.length > 1, runs.every(x => x.workflow_id === cat.id && x.days === '2')], [true, true], 'the series and its open run')
await asSystem()
await db.exec(`SELECT public.mkt_run_make('${r.id}', 60, '2027-03-01')`)
const late = (await peek(`SELECT id FROM public.mkt_projects WHERE series_id = $1 AND run_no = 60`, [r.id]))[0]
check([(await proj(late.id)).workflow_version, (await proj(late.id)).finish.picText], [1, 'Done!'], 'a run opened later')

// ── Refused ──
await as(U.josiah, MANAGER)
const before = await peek1('SELECT count(*)::int FROM public.mkt_projects')
await refuses(MAKE, args('quick', 'X', null, 9), /not there any more/, 'a version there never was')
await refuses(MAKE, args('quick', 'X', null, 1, [{ ...sent[0], appr: [{ ids: ['assign'], rule: 'any' }] }]), /pick who approves/, '“picked at assignment” still to pick')
await refuses(MAKE, args('quick', 'X', null, 1, [{ ...sent[0], form: [{ ...field, rows: 'x'.repeat(5) }, { ...field, label: 'B', rows: ['x'] }] }]), /rows cannot be kept/, 'rows that are not rows')
check(await peek1('SELECT count(*)::int FROM public.mkt_projects'), before, 'a refusal makes no task')
await as(U.ali, ['marketing.view'])
await refuses(PICK, [], /not open to your account/, 'View starts nothing')
await refuses(MAKE, args('quick', 'X'), /not open to your account/, 'nor makes one')
check([await peek1(`SELECT has_function_privilege('anon', 'public.mkt_workflow_picker()', 'EXECUTE')`),
  await peek1(`SELECT bool_or(has_function_privilege('anon', oid, 'EXECUTE')) FROM pg_proc WHERE proname = 'mkt_task_from_template'`)], [false, false], 'never the publishable key')

console.log(`marketing task from template: ${checks} checks passed`)
