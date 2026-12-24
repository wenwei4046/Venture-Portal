// Local PostgreSQL regression for 20261224180000 (2026-12-24 — a stage's due day dragged on the Calendar): the day moved
// and the later stages with it by working days, who may, what is refused, the log and who is told, and the move taken back.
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
const moves = await sql('20261224180000_marketing_stage_move.sql')
await db.exec(moves)
await db.exec(moves) // twice: nothing changes, nothing breaks

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const MOVE = 'SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)'
const UNDO = 'SELECT public.mkt_stage_move_undo($1, $2)'
// A Monday four weeks ahead, so that no day here is ever in the past.
const mon = await peek1(`SELECT (date_trunc('week', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + 28))::date::text`)
const day = n => new Date(Date.parse(`${mon}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)

/** A task of Mei's in five stages: the first done, then due Monday, Wednesday, Friday and the Tuesday after. */
let made = 0
async function task(extra = {}) {
  const p = { kind: 'quick', status: 'active', owner: S.mei, ...extra }
  const pid = id(900 + ++made)
  await peek(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status, cur, owner_staff, created_by)
              VALUES ($1, $2, $3, $4, 'Sofa video', $5, 1, $6, $7)`, [pid, `TSK-CAR-2612-${900 + made}`, CAR, p.kind, p.status, p.owner, U.mei])
  const rows = [['Idea', -3, 'done', S.mei], ['Script', 0, 'accepted', S.mei], ['Shoot', 2, 'planned', S.ali], ['Edit', 4, 'planned', S.ali], ['Post', 8, 'planned', S.josiah]]
  for (const [i, [name, due, status, who]] of rows.entries()) {
    await peek(`INSERT INTO public.mkt_stages (project_id, idx, name, owner_staff, starts_on, due_on, status) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [pid, i, name, who, day(due - 1), day(due), status])
  }
  return pid
}
const dues = async pid => (await peek(`SELECT due_on::text AS d FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx`, [pid])).map(r => r.d)
const told = async pid => (await peek(`SELECT u.name, n.title FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id WHERE n.ref_id = $1 ORDER BY u.name, n.created_at`, [pid])).map(r => [r.name, r.title])
const D = [-3, 0, 2, 4, 8].map(day)

// ── The owner drags a stage two working days on: every later one moves by two, over the weekend ──
const t = await task()
await as(U.mei, STAFF)
const r = await one(MOVE, [t, 2, day(4), day(2)])
check(r.later, 2, 'two later stages moved')
check(await dues(t), [D[0], D[1], day(4), day(8), day(10)], 'Wed → Fri; Fri → Tue; Tue → Thu')
check((await peek(`SELECT starts_on::text AS d FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx`, [t])).map(x => x.d).slice(2), [day(1), day(7), day(9)], 'their starts too, the dragged one’s kept')
const [log] = await peek(`SELECT actor_name, action, stage_name, from_to FROM public.mkt_events WHERE project_id = $1`, [t])
const short = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).replace(/(\w+) (\d+)/, '$2 $1')
check([log.action, log.stage_name, log.from_to], ['moved', 'Shoot', `${short(day(2))} → ${short(day(4))}`], 'a line on its log')
check(await told(t), [['Ali', `Shoot is now due ${short(day(4))}`], ['Sia Josiah', `Post is now due ${short(day(10))}`]], 'each doer told once')

// ── Taken back, day for day; once ──
await one(UNDO, [t, r.event])
check(await dues(t), D, 'back as they were')
check((await peek(`SELECT action FROM public.mkt_events WHERE project_id = $1 ORDER BY id`, [t])).map(x => x.action), ['moved', 'moved back'], 'both on the log')
await refuses(UNDO, [t, r.event], /changed since/, 'not twice')

// ── Earlier: the later ones come along, never before the day it moved to ──
const e = await one(MOVE, [t, 3, day(3), day(4)])
check(await dues(t), [D[0], D[1], D[2], day(3), day(7)], 'Fri → Thu; Tue → Mon')
await as(U.josiah, MANAGER)
await refuses(UNDO, [t, e.event], /not yours/, 'only whoever moved it takes it back')
await one(MOVE, [t, 3, day(5), day(3)])
check((await dues(t))[4], day(8), 'a manager may; to a Saturday: one working day passed')
await as(U.mei, STAFF)
await refuses(UNDO, [t, e.event], /changed since/, 'nor once it was moved again')
await as(U.josiah, MANAGER)
await one(MOVE, [t, 3, day(7), day(5)])
await one(MOVE, [t, 3, day(5), day(7)])
check((await dues(t)).slice(3).every(d => d >= day(5)), true, 'never before it')

// ── Who, and what is refused ──
const u = await task()
await as(U.ali, STAFF)
await refuses(MOVE, [u, 2, day(4), day(2)], /owner, or Marketing's managers/, 'a doer who does not own it')
await as(U.mei, ['marketing.view'])
await refuses(MOVE, [u, 2, day(4), day(2)], /not open to your account/, 'the owner without Edit')
await as(null, [], 'anon')
await refuses(MOVE, [u, 2, day(4), day(2)], /permission denied/, 'nobody signed in')
await as(U.mei, STAFF)
await assert.rejects(q(MOVE, [u, 2, day(4), day(1)]), err => err.code === 'PT409')
checks++
await refuses(MOVE, [u, 0, day(4), D[0]], /is done/, 'a finished stage')
await refuses(MOVE, [u, 2, '2020-01-01', day(2)], /today or a later day/, 'the past')
await refuses(MOVE, [u, 2, day(2), day(2)], /already/, 'the same day')
await refuses(MOVE, [u, 3, day(1), day(4)], /Shoot comes first/, 'before the stage before it')
await refuses(MOVE, [u, 9, day(1), day(4)], /no day to move/, 'a stage it has not')
await peek(`INSERT INTO public.mkt_subtasks (project_id, stage_idx, title, assignee, due_on) VALUES ($1, 2, 'Props', $2, $3)`, [u, S.ali, day(2)])
await refuses(MOVE, [u, 2, day(1), day(2)], /subtask of Shoot/, 'before its subtask')
check(await dues(u), D, 'nothing moved')
for (const x of [{ status: 'done' }, { status: 'cancelled' }]) {
  const c = await task(x)
  await as(U.mei, STAFF)
  await refuses(MOVE, [c, 2, day(4), day(2)], /not open/, `${x.status}`)
}
for (const f of ['mkt_shift_work_days(current_date, 1)', `mkt_may_move('${S.mei}')`, `mkt_stage_move_tell('${u}', '{1}')`]) await refuses(`SELECT public.${f}`, [], /permission denied/, f)

console.log(`marketing stage move: ${checks} checks passed`)
