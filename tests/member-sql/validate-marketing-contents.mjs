// Local PostgreSQL regression for 20261220240000 (2026-12-20 — the Content Tracker). No live I/O.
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
await db.exec(await sql('20261117120000_marketing_project_delete.sql'))
const mine = await sql('20261220240000_marketing_contents.sql')
await db.exec(mine)
await db.exec(mine) // twice: nothing changes, nothing breaks
// 20261224190000 — a content on its tasks' trails; what the tracker's own tests below read stays as it was.
const trail = await sql('20261224190000_marketing_content_trail.sql')
await db.exec(trail)
await db.exec(trail)

for (const [fn, open] of [['mkt_contents_list()', true], ['mkt_content_save(uuid, integer, jsonb)', true], ['mkt_content_delete(uuid)', true], ['mkt_task_contents(uuid)', true], ['mkt_content_words(text, text)', false]])
  check([await peek1(`SELECT has_function_privilege('anon', $1, 'EXECUTE')`, [`public.${fn}`]), await peek1(`SELECT has_function_privilege('authenticated', $1, 'EXECUTE')`, [`public.${fn}`])], [false, open], fn)
for (const t of ['mkt_contents', 'mkt_content_tasks']) check(await peek1(`SELECT has_table_privilege('authenticated', $1, 'SELECT')`, [`public.${t}`]), false, `${t}: through its functions`)

const CREATOR = ['marketing.view', 'marketing.create', 'marketing.edit']
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const SAVE = `SELECT public.mkt_content_save($1, $2, $3::jsonb)`
const LIST = `SELECT public.mkt_contents_list()`
const save = (id, rev, c) => one(SAVE, [id, rev, JSON.stringify(c)])
const no = (id, rev, c, re, why) => refuses(SAVE, [id, rev, JSON.stringify(c)], re, why)
await as(U.mei, CREATOR)
const t = await one(`SELECT public.mkt_task_create($1, 'quick', 'Raya visual', 'ads', 'Do it', $2::jsonb, NULL, NULL, NULL, NULL)`,
  [CAR, JSON.stringify([{ name: 'Design', dept: '', who: S.ali, sla: 1, appr: [], form: [] }])])
await as(U.mei, ['marketing.view'])
await no(null, 0, { kind: 'image', title: 'A' }, /cannot change contents/, 'View adds none')
await as(U.mei, CREATOR)
const ad = await save(null, 0, { kind: 'image', title: '  Raya   ad ', sub: CAR, campaign: ' Raya ', owner: S.ali, tasks: [t.id, t.id] })
const read = async () => (await one(LIST)).contents
check((await read()).map(c => [c.title, c.campaign, c.kind, c.stage, c.status, c.rev, c.liveAt, c.tasks.map(x => x.id)]),
  [['Raya ad', 'Raya', 'image', 'Preparing', 'Not Launched', 1, null, [t.id]]], 'starts at its first stage, not launched')
await no(null, 0, { kind: 'radio', title: 'A' }, /Image Ad/, 'three kinds only')
await no(null, 0, { kind: 'image', title: ' ' }, /name/, 'a name')
await no(null, 0, { kind: 'image', title: 'A', stage: 'Shooting' }, /not one of/, 'another kind’s stage')
await no(null, 0, { kind: 'social', title: 'A', status: 'Winning' }, /not one of/, 'another kind’s status')
await no(null, 0, { kind: 'image', title: 'A', postLink: 'javascript:alert(1)' }, /https/, 'a web address only')
await no(null, 0, { kind: 'image', title: 'A', owner: id(99) }, /not on Marketing/, 'the owner is on the team')
await no(null, 0, { kind: 'image', title: 'A', tasks: [id(98)] }, /not there/, 'a task that is there')

// Fatigue and back: the task is never touched; the kind never changes; somebody else's older page is refused.
const was = await peek1(`SELECT status FROM public.mkt_projects WHERE id = $1`, [t.id])
await as(U.ali, STAFF)
await save(ad, 1, { kind: 'video', title: 'Raya ad', stage: 'Ready to Launch', status: 'Fatigue', tasks: [t.id] })
const now1 = (await read())[0]
check([now1.kind, now1.status, now1.rev, now1.liveAt !== null, now1.mine], ['image', 'Fatigue', 2, true, false], 'launched, the moment kept; not theirs to delete')
check(await peek1(`SELECT status FROM public.mkt_projects WHERE id = $1`, [t.id]), was, 'its task stays as it was')
await no(ad, 1, { title: 'Old page' }, /changed this content since/, 'an older page')
await save(ad, 2, { title: 'Raya ad', status: 'Scaling', stage: 'Ready to Launch', tasks: [] })
const now2 = (await read())[0]
check([now2.liveAt, now2.tasks], [now1.liveAt, []], 'the first launch stays; its task unlinked')
// The task's own trail (20261224190000): linked, its stage and status, taken off — each once, and who did it.
check((await peek(`SELECT action, from_to, data ->> 'code' AS code, actor_user FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'content%' ORDER BY id`, [t.id]))
  .map(e => [e.action, e.from_to, e.code, e.actor_user]), [
  ['content linked', null, 'IMG-0001', U.mei],
  ['content moved', 'Preparing → Ready to Launch', 'IMG-0001', U.ali],
  ['content moved', 'Not Launched → Fatigue', 'IMG-0001', U.ali],
  ['content unlinked', null, 'IMG-0001', U.ali],
], 'the task’s trail tells the content’s')
const OF = `SELECT public.mkt_task_contents($1)`
check(await one(OF, [t.id]), [], 'a content taken off the task is not on its page')
await save(ad, 3, { title: 'Raya ad', status: 'Scaling', stage: 'Ready to Launch', tasks: [t.id] })
check((await one(OF, [t.id])).map(c => [c.id, c.kind, c.stage, c.status]), [[ad, 'image', 'Ready to Launch', 'Scaling']], 'linked again, on its page')
check((await read())[0].tasks.map(x => [x.cur, x.stages, x.stage]), [[0, 1, 'Design']], 'each linked task says its stage')
await refuses(`SELECT public.mkt_content_delete($1)`, [ad], /Only whoever added/, 'not theirs to delete')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_content_delete($1)`, [ad])
check(await read(), [], 'a manager deletes any')
check(await one(OF, [t.id]), [], 'nor on its task')
await no(ad, 4, { title: 'Back' }, /not there/, 'a deleted one takes no change')
await as(U.mei, [])
await refuses(LIST, [], /not open to your account/, 'Marketing · View reads it')
await refuses(OF, [t.id], /not open to your account/, 'and a task’s')

console.log(`marketing contents: ${checks} checks passed`)
