// Local PostgreSQL regression for 20261220180000 (2026-12-20 — the user's General Question list: a task deleted by whoever
// opened it, finished tasks, the Ideation Bank, who is told once a task is done). No live I/O.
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
const mine = await sql('20261220180000_marketing_general_questions.sql')
await db.exec(mine)
await db.exec(mine) // twice: nothing changes, nothing breaks

const CREATOR = ['marketing.view', 'marketing.create', 'marketing.edit']
const VIEW = ['marketing.view']
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const st = (name, who) => ({ name, dept: '', who, sla: 1, appr: [], form: [] })
const CREATE = `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'Do it', $3::jsonb, NULL, NULL, NULL, NULL)`
const make = async (title, stages) => one(CREATE, [CAR, title, JSON.stringify(stages)])
const col = (pid, c) => peek1(`SELECT ${c} FROM public.mkt_projects WHERE id = $1`, [pid])

for (const fn of ['mkt_done_tasks(boolean)', 'mkt_ideas_list()', 'mkt_idea_save(uuid, text, text, text, uuid)', 'mkt_idea_delete(uuid)', 'mkt_task_notify(uuid, uuid[])', 'mkt_project(text)'])
  check([await peek1(`SELECT has_function_privilege('anon', $1, 'EXECUTE')`, [`public.${fn}`]), await peek1(`SELECT has_function_privilege('authenticated', $1, 'EXECUTE')`, [`public.${fn}`])], [false, true], fn)
for (const fn of ['mkt_may_delete(uuid)', 'mkt_may_restore(uuid)'])
  check(await peek1(`SELECT has_function_privilege('authenticated', $1, 'EXECUTE')`, [`public.${fn}`]), false, `${fn}: a helper only`)
check(await peek1(`SELECT has_table_privilege('authenticated', 'public.mkt_ideas', 'SELECT')`), false, 'the ideas are read through their function')

// ── 1. Delete: whoever opened it, a manager; nobody else ───────────────────────────────────────────────────
const DEL = `SELECT public.mkt_project_delete($1)`
await as(U.mei, CREATOR)
const A = await make('Raya visual', [st('Design', S.ali)])
const P = await make('Still running', [st('Design', S.josiah)])
await as(U.ali, CREATOR)
await refuses(DEL, [A.id], /Only whoever opened a task/, 'its doer deletes nothing')
await as(U.mei, VIEW)
await refuses(DEL, [A.id], /Only whoever opened a task/, 'View alone deletes nothing')
await as(U.mei, CREATOR)
const gone = await one(DEL, [A.id])
check([gone.title, await col(A.id, 'status')], ['Raya visual', 'cancelled'], 'its opener deletes it')
await as(U.ali, CREATOR)
await refuses(`SELECT public.mkt_project_restore($1)`, [gone.batch], /Only whoever deleted it/, 'somebody else puts nothing back')
await as(U.mei, CREATOR)
check(await one(`SELECT public.mkt_project_restore($1)`, [gone.batch]), { rows: 1 }, 'Undo by whoever deleted it')
await asSystem()
await db.exec(`UPDATE public.mkt_projects SET kind = 'deliverable', parent_id = '${P.id}' WHERE id = '${A.id}'`)
await as(U.mei, CREATOR)
await refuses(DEL, [A.id], /Only whoever opened a task/, 'a deliverable stays the managers’')
await asSystem()
await db.exec(`UPDATE public.mkt_projects SET kind = 'quick', parent_id = NULL WHERE id = '${A.id}'`)
await as(U.josiah, MANAGER)
const m = await one(DEL, [A.id])
check(m.rows, 1, 'a manager deletes anybody’s')
await one(`SELECT public.mkt_project_restore($1)`, [m.batch])

// ── 4. Told once it is done ────────────────────────────────────────────────────────────────────────────────
const TELL = `SELECT public.mkt_task_notify($1, $2::uuid[])`
await as(U.ali, STAFF)
await refuses(TELL, [A.id, [S.ali]], /Only whoever opened the task/, 'its doer does not say who is told')
await as(U.mei, CREATOR)
await refuses(TELL, [A.id, [id(99)]], /not on Marketing/, 'somebody off the team')
await one(TELL, [A.id, [S.josiah, S.josiah, S.ali]])
check((await one(`SELECT public.mkt_project($1)`, [A.id])).project.notifyDone.sort(), [S.josiah, S.ali].sort(), 'kept once each, on the task’s page')
const doneTold = pid => peek(`SELECT user_id FROM public.app_notifications WHERE ref_id = $1 AND data ->> 'type' = 'done'`, [pid]).then(r => r.map(x => x.user_id))

// ── 2. One's own finished tasks ────────────────────────────────────────────────────────────────────────────
const MINE = `SELECT public.mkt_done_tasks(true)`
await as(U.ali, STAFF)
check(await one(MINE), [], 'nothing done yet')
await as(U.mei, CREATOR)
const B = await make('Price banner', [st('Design', S.ali), st('Post', S.mei)])
// Ali's login closes A, and finishes their part of B.
await as(U.ali, STAFF)
const asOwner = async (sqlText, params) => { // the stage machine itself, as the caller (a helper nobody calls)
  await db.exec('RESET ROLE')
  return q(sqlText, params)
}
await asOwner(`SELECT public.mkt_advance($1)`, [A.id])
check(await doneTold(A.id), [U.josiah], 'told: the one picked — never whoever closed it')
await as(U.ali, STAFF)
await asOwner(`SELECT public.mkt_advance($1)`, [B.id])
await as(U.ali, STAFF)
const list = await one(MINE)
check(list.map(x => [x.title, x.closed, x.parts]).sort(), [['Price banner', false, ['Design']], ['Raya visual', true, ['Design']]], 'the task done, and their part done of one still running')
check([list[0].sub !== '', /^\d{4}-\d\d-\d\d$/.test(list[0].day)], [true, true], 'for whom, and the day')
await as(U.mei, CREATOR)
check((await one(MINE)).map(x => x.title), ['Raya visual'], 'whoever opened it finds it too; their stage still open keeps the other off')
await as(U.josiah, MANAGER)
const all = await one(`SELECT public.mkt_done_tasks(false)`)
check(all.map(x => [x.title, x.mine]), [['Raya visual', false]], 'everybody’s: only what is done, not theirs')
await as(U.mei, CREATOR)
await refuses(TELL, [A.id, []], /closed/, 'a done task takes no change')
await one(DEL, [A.id])
check(await one(MINE), [], 'a deleted task is not listed')
await as(U.mei, [])
await refuses(MINE, [], /not open to your account/, 'Marketing · View reads it')

// A run tells its series' people; each once, beside its template's own.
await as(U.mei, CREATOR)
const R = await make('Monthly', [st('Design', S.ali)])
const R2 = await make('Monthly run', [st('Design', S.ali)])
await one(TELL, [R.id, [S.josiah]])
await asSystem()
await db.exec(`UPDATE public.mkt_projects SET kind = 'recurring' WHERE id = '${R.id}'`)
await db.exec(`UPDATE public.mkt_projects SET kind = 'recurring', series_id = '${R.id}', run_no = 1, finish = '{"notify":["mm","req"]}' WHERE id = '${R2.id}'`)
await as(U.mei, CREATOR)
check((await one(`SELECT public.mkt_project($1)`, [R2.id])).project.notifyDone, [S.josiah], 'a run reads its series’')
await as(U.ali, STAFF)
await asOwner(`SELECT public.mkt_advance($1)`, [R2.id])
check((await doneTold(R2.id)).sort(), [U.josiah, U.mei].sort(), 'the template’s people and the series’, each once')

// ── 3. The Ideation Bank ───────────────────────────────────────────────────────────────────────────────────
const SAVE = `SELECT public.mkt_idea_save($1, $2, $3, $4, $5)`
await as(U.mei, VIEW)
await refuses(SAVE, [null, 'Cat video', '', null, null], /cannot write ideas/, 'View writes none')
await as(U.mei, CREATOR)
const idea = await one(SAVE, [null, '  Cat   video ', 'A cat on every sofa', 'https://x.com/a', CAR])
await refuses(SAVE, [null, ' ', '', null, null], /title/, 'a title is needed')
await refuses(SAVE, [null, 'x', '', 'javascript:alert(1)', null], /https/, 'a web address only')
await as(U.ali, STAFF)
const read = await one(`SELECT public.mkt_ideas_list()`)
check(read.ideas.map(i => [i.title, i.note, i.link, i.sub, i.mine]), [['Cat video', 'A cat on every sofa', 'https://x.com/a', CAR, false]], 'everybody reads it')
await refuses(SAVE, [idea, 'Dog video', '', null, null], /Only whoever wrote/, 'changed by its writer')
await refuses(`SELECT public.mkt_idea_delete($1)`, [idea], /Only whoever wrote/, '…and deleted')
await as(U.josiah, MANAGER)
await one(SAVE, [idea, 'Dog video', '', null, null])
check((await one(`SELECT public.mkt_ideas_list()`)).ideas.map(i => [i.title, i.sub, i.mine]), [['Dog video', null, true]], 'a manager changes any')
await as(U.mei, CREATOR)
await one(`SELECT public.mkt_idea_delete($1)`, [idea])
check((await one(`SELECT public.mkt_ideas_list()`)).ideas, [], 'deleted')
await refuses(SAVE, [idea, 'Back', '', null, null], /not there/, 'a deleted one takes no change')
check((await peek(`SELECT page FROM public.permission_page_tabs WHERE tab_id = 'mkt.projects' AND page IN ('/marketing/ideas', '/marketing/tasks', '/marketing/team') ORDER BY page`)).map(x => x.page),
  ['/marketing/ideas', '/marketing/tasks', '/marketing/team'], 'the three pages, on the Projects tab')

console.log(`marketing general questions: ${checks} checks passed`)
