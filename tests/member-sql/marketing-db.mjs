// Marketing's database as production runs it, in PGlite — for the suites of Marketing View v2 (2026-12-26). The parts of the
// portal its functions ask (who is signed in, what they may do, People, the notices) stand in; every Marketing migration
// runs in its order, so each function is production's own body (validate-marketing-accept-start.mjs holds the ones it
// changes to production's md5). No live I/O.
//
//   const m = await marketingDb({ until: '20261224190000' })   every migration up to and with that one
//   await m.as(m.U.mei, m.STAFF)                                signed in as Mei, with those actions
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../../supabase/migrations/', import.meta.url)
/** A migration as it is applied: LF, whatever this checkout holds. */
export const sql = async name => (await readFile(new URL(name, migrations), 'utf8')).replace(/\r\n/g, '\n')
export const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

export const VIEW = ['marketing.view']
export const STAFF = ['marketing.view', 'marketing.edit']
export const MAKER = ['marketing.view', 'marketing.create', 'marketing.edit']
export const MANAGER = ['marketing.view', 'marketing.create', 'marketing.edit', 'marketing.approve', 'marketing.manage']
/** Marketing's people: Josiah manages, Kai has no login, Lee is Finance's, Boss is the shared login nobody's record names. */
export const U = { josiah: id(1), mei: id(2), ali: id(3), lee: id(4), siti: id(5), boss: id(9) }
export const S = { josiah: id(11), mei: id(12), ali: id(13), lee: id(14), siti: id(15), kai: id(16) }

const CHAIN = ['20261023214100_marketing_core.sql', '20261023234000_marketing_tasks.sql', '20261023235500_marketing_workflows.sql',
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
  '20261025181000_marketing_product_pause.sql', '20261025191000_marketing_option_lists.sql', '20261025201000_marketing_opened_from.sql',
  '20261025211000_marketing_new_drafts.sql', '20261025221000_marketing_task_minutes.sql', '20261025231000_marketing_task_pic.sql',
  '20261025235000_marketing_task_pic_stage.sql', '20261025235500_marketing_key_dates.sql', '20261025235800_marketing_ads_reports.sql',
  '20261025235900_marketing_pic_ads.sql', '20261026001000_marketing_ads_report_days.sql', '20261026002000_marketing_ads_due.sql',
  '20261026003000_marketing_ads_pdf.sql', '20261029200000_payment_request_approval.sql', '20261112180000_marketing_minutes_builder_v2.sql',
  '20261112203000_marketing_minutes_title_field.sql', '20261112204000_marketing_minutes_title_never_required.sql',
  '20261113200000_marketing_wf_builder_v2.sql', '20261113210000_marketing_wf_engine_v2.sql', '20261114000000_marketing_approver_anyone.sql',
  '20261117120000_marketing_project_delete.sql', '20261207100000_marketing_minutes_locked_optional.sql',
  '20261207110000_marketing_minutes_delete_unused.sql', '20261207120000_marketing_workflow_delete_unused.sql', '20261208201500_conflicts_raise_pt409_not_40001.sql',
  '20261220120000_marketing_minutes_list.sql', '20261220140000_marketing_approver_reassign.sql', '20261220160000_marketing_quick_field_settings.sql',
  '20261220180000_marketing_general_questions.sql', '20261220200000_marketing_canvas_blocks.sql', '20261220240000_marketing_contents.sql',
  '20261224100000_marketing_task_from_template.sql', '20261224170000_marketing_buddies.sql', '20261224180000_marketing_stage_move.sql',
  '20261224190000_marketing_content_trail.sql', '20261227010000_marketing_accept_start.sql', '20261227020000_marketing_my_space.sql', '20261227030000_marketing_new_task.sql',
  '20261227050000_marketing_campaign_records.sql', '20261227055000_marketing_calendar_v2.sql', '20261227080000_marketing_tracking_figures.sql',
  '20261227090000_marketing_library_folders.sql', '20261227040000_marketing_comments.sql',
  '20261227120000_marketing_performance.sql', '20261227130000_marketing_home.sql', '20261227110000_marketing_product_stories.sql',
  '20261227060000_marketing_minutes_v3.sql']

/** Of a migration that is mostly another module's, the statements about Marketing's functions alone. */
const ONLY_MARKETING = {
  '20261029200000_payment_request_approval.sql': text =>
    text.slice(text.indexOf('CREATE OR REPLACE FUNCTION pg_temp.swap_check'), text.indexOf('-- ── Who may call them')),
}

/** `until`: every migration up to and with that one; `skip`: but these (a suite that runs its own itself, twice). */
export async function marketingDb({ until = '99999999999999', skip = [] } = {}) {
  const db = new PGlite()
  const q = async (text, params = []) => (await db.query(text, params)).rows
  const one = async (text, params = []) => Object.values((await q(text, params))[0])[0]
  /** As the database's owner, whoever is signed in. */
  const peek = async (text, params = []) => {
    const [{ cu, su }] = await q('SELECT current_user AS cu, session_user AS su')
    await db.exec('RESET ROLE')
    try {
      return await q(text, params)
    } finally {
      if (cu !== su) await db.exec(`SET ROLE ${cu}`)
    }
  }
  const peek1 = async (text, params = []) => Object.values((await peek(text, params))[0])[0]
  const as = async (user, actions = [], role = 'authenticated') => {
    await db.exec('RESET ROLE')
    await q(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false),
                    set_config('test.actions', $3, false)`, [user ?? '', role ?? '', actions.join(',')])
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
    -- The other buckets' policy helpers (20261023150000 carries every storage.objects policy), and what other modules
    -- answer Marketing's readers: none is under test here.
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
    CREATE FUNCTION public.payment_requests_waiting_count() RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT 0::bigint $$;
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

    INSERT INTO public.users (id, name, email) VALUES
      ('${U.josiah}', 'Sia Josiah', 'josiah@x.my'), ('${U.mei}', 'Mei', 'mei@x.my'), ('${U.ali}', 'Ali', 'ali@x.my'), ('${U.lee}', 'Lee', 'lee@x.my'),
      ('${U.siti}', 'Siti', 'siti@x.my'), ('${U.boss}', 'Principal', 'boss@x.my');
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

  const run = async name => {
    const text = await sql(name)
    try {
      await db.exec(ONLY_MARKETING[name] ? ONLY_MARKETING[name](text) : text)
    } catch (e) {
      await db.exec('ROLLBACK').catch(() => undefined)
      throw new Error(`${name}: ${e.message}`)
    }
  }
  await run('20261023150000_file_storage_r2.sql')
  for (const m of CHAIN) if (m.slice(0, 14) <= until && !skip.includes(m)) await run(m)

  // Suites count what they checked, and say it at the end.
  let checks = 0
  const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
  const refuses = async (text, params, pattern, what) => {
    await assert.rejects(q(text, params), err => {
      assert.match(String(err.message), pattern, what)
      return true
    }, what)
    checks++
  }
  return { db, q, one, peek, peek1, as, asSystem, run, check, refuses, done: name => console.log(`${name}: ${checks} checks passed`) }
}
