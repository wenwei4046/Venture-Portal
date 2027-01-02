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
/** One function as the migration that last wrote it whole has it. */
export const functionOf = async (name, fn) => {
  const text = await sql(name)
  const from = text.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`)
  const tag = /AS (\$\w*\$)/.exec(text.slice(from))[1]
  return text.slice(from, text.indexOf(`${tag};`, text.indexOf(tag, from) + tag.length) + tag.length + 1)
}

export const VIEW = ['marketing.view']
export const STAFF = ['marketing.view', 'marketing.edit']
export const MAKER = ['marketing.view', 'marketing.create', 'marketing.edit']
export const MANAGER = ['marketing.view', 'marketing.create', 'marketing.edit', 'marketing.approve', 'marketing.manage']
/** Marketing's people: Josiah manages, Kai has no login, Lee is Finance's, Boss is the shared login nobody's record names. */
export const U = { josiah: id(1), mei: id(2), ali: id(3), lee: id(4), siti: id(5), boss: id(9) }
export const S = { josiah: id(11), mei: id(12), ali: id(13), lee: id(14), siti: id(15), kai: id(16) }

export const CHAIN = ['20261023214100_marketing_core.sql', '20261023234000_marketing_tasks.sql', '20261023235500_marketing_workflows.sql',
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
  '20261026003000_marketing_ads_pdf.sql', '20261026023000_marketing_bill_import.sql', '20261029200000_payment_request_approval.sql',
  '20261112180000_marketing_minutes_builder_v2.sql', '20261112203000_marketing_minutes_title_field.sql',
  '20261112204000_marketing_minutes_title_never_required.sql', '20261113100000_marketing_quotes.sql', '20261113160000_marketing_product_wf_optional.sql',
  '20261113200000_marketing_wf_builder_v2.sql', '20261113210000_marketing_wf_engine_v2.sql', '20261113220000_marketing_product_begin_unlinked.sql',
  '20261114000000_marketing_approver_anyone.sql', '20261114010000_marketing_quote_delete.sql', '20261116200000_marketing_product_builder_v2.sql',
  '20261117120000_marketing_project_delete.sql', '20261207100000_marketing_minutes_locked_optional.sql',
  '20261207110000_marketing_minutes_delete_unused.sql', '20261207120000_marketing_workflow_delete_unused.sql', '20261208201500_conflicts_raise_pt409_not_40001.sql',
  '20261220120000_marketing_minutes_list.sql', '20261220140000_marketing_approver_reassign.sql', '20261220160000_marketing_quick_field_settings.sql',
  '20261220180000_marketing_general_questions.sql', '20261220200000_marketing_canvas_blocks.sql', '20261220240000_marketing_contents.sql',
  '20261224100000_marketing_task_from_template.sql', '20261224170000_marketing_buddies.sql', '20261224180000_marketing_stage_move.sql',
  '20261224190000_marketing_content_trail.sql', '20261227010000_marketing_accept_start.sql', '20261227020000_marketing_my_space.sql', '20261227030000_marketing_new_task.sql',
  '20261227050000_marketing_campaign_records.sql', '20261227055000_marketing_calendar_v2.sql', '20261227080000_marketing_tracking_figures.sql',
  '20261227090000_marketing_library_folders.sql', '20261227040000_marketing_comments.sql',
  '20261227120000_marketing_performance.sql', '20261227130000_marketing_home.sql', '20261227110000_marketing_product_stories.sql', '20261227100000_marketing_sold_lines.sql',
  '20261227060000_marketing_minutes_v3.sql', '20261227150000_marketing_tracking_passed.sql',
  '20261227160000_marketing_sold_lines_after_the_month.sql', '20261227224500_marketing_sold_tab.sql',
  '20261227235000_marketing_campaign_picks.sql', '20261227200100_marketing_late_by_own_days.sql',
  '20261227200200_marketing_who_has_left.sql', '20261227203000_marketing_performance_for_all.sql',
  '20261227234500_marketing_names_and_companies.sql', '20261227234000_marketing_bills_and_their_tasks.sql',
  '20261228001000_marketing_press_for_a_colleague.sql', '20261227220000_marketing_minutes_signed_by_all.sql',
  '20261227210500_marketing_buddies_bring_tags.sql', '20261227223000_marketing_products_to_the_pos.sql',
  '20261228014500_marketing_chat_things.sql', '20261228030000_marketing_one_due_day.sql', '20261228031000_marketing_what_is_missing.sql', '20261228032000_marketing_done_said_once.sql', '20261228040000_marketing_two_old_due_days.sql', '20261228041000_marketing_one_name.sql',
  '20261231034000_marketing_library_folder_in_folder.sql', '20261231040000_marketing_in_charge_and_day_kind.sql', '20261231050000_marketing_work_tags.sql', '20261231060000_marketing_own_stage_passed_on.sql', '20261231070000_marketing_default_warranty.sql',
  '20270101200000_marketing_delivery_photos.sql', '20270101210000_marketing_delivery_review.sql', '20270102010000_marketing_photo_edit.sql', '20270101220000_marketing_homes_go_out.sql',
  '20270102040000_marketing_photo_pin.sql', '20270102233000_marketing_home_colour.sql', '20270108100000_marketing_pos_photo.sql']

/** Written over these: a suite that leaves one of them out, to run it by itself, leaves what stands on it out as well. */
const OVER = { '20270101200000_marketing_delivery_photos.sql': ['20261227060000_marketing_minutes_v3.sql', '20261227110000_marketing_product_stories.sql'],
  '20270101210000_marketing_delivery_review.sql': ['20270101200000_marketing_delivery_photos.sql'],
  '20270102010000_marketing_photo_edit.sql': ['20270101210000_marketing_delivery_review.sql'],
  '20270101220000_marketing_homes_go_out.sql': ['20261227223000_marketing_products_to_the_pos.sql', '20261231070000_marketing_default_warranty.sql', '20270101210000_marketing_delivery_review.sql'],
  '20270102040000_marketing_photo_pin.sql': ['20270102010000_marketing_photo_edit.sql', '20270101220000_marketing_homes_go_out.sql'],
  '20270102233000_marketing_home_colour.sql': ['20270102040000_marketing_photo_pin.sql'],
  '20270108100000_marketing_pos_photo.sql': ['20261227110000_marketing_product_stories.sql', '20261227223000_marketing_products_to_the_pos.sql'] }

/** Finance's side as production keeps it (2026-12-27), as far as Marketing's billing touches it: its chart, its invoices with their lines, a month
 * closed, a receipt; mint_invoice_no and address_compose are production's own bodies, a company's receivable account is its lookup. */
const FINANCE = `
  ALTER TABLE public.payment_vouchers ADD COLUMN invoice_id uuid, ADD COLUMN payment_date date, ADD COLUMN direction text;
  CREATE TYPE public.account_type AS ENUM ('asset', 'liability', 'equity', 'revenue', 'expense', 'fixed_asset', 'cost', 'other_income');
  CREATE TYPE public.billing_mode AS ENUM ('marketing_project', 'non_billable', 'hr_attribution');
  CREATE TYPE public.invoice_status AS ENUM ('draft', 'issued', 'paid', 'paid_via_netting', 'voided');
  CREATE TYPE public.billable_to_kind AS ENUM ('subsidiary', 'director', 'dept_pool', 'freetext');
  CREATE TABLE public.chart_of_accounts (code varchar(20) PRIMARY KEY, name text NOT NULL, type public.account_type NOT NULL,
    parent_code varchar(20), is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_no varchar UNIQUE, contract_id uuid, company_id uuid REFERENCES public.companies(id),
    period_month date NOT NULL CONSTRAINT period_is_first_of_month CHECK (EXTRACT(day FROM period_month) = 1),
    billing_mode public.billing_mode NOT NULL, base_amount numeric(15,2) CHECK (base_amount IS NULL OR base_amount >= 0),
    total_amount numeric(15,2) NOT NULL CHECK (total_amount > 0), status public.invoice_status NOT NULL DEFAULT 'draft',
    version integer NOT NULL DEFAULT 1, created_by uuid NOT NULL REFERENCES public.users(id), created_at timestamptz NOT NULL DEFAULT now(),
    invoice_date date, due_date date, description text, reference_no text, billable_to_type public.billable_to_kind NOT NULL,
    billable_to_department_id uuid, billable_to_freetext_name text, category_code varchar, billable_to_freetext_address text,
    billable_to_freetext_phone text, billable_to_freetext_email text,
    billable_to_freetext_address_parts jsonb CHECK (billable_to_freetext_address_parts IS NULL OR jsonb_typeof(billable_to_freetext_address_parts) = 'object'),
    settlement_voucher_id uuid REFERENCES public.payment_vouchers(id),
    CONSTRAINT inv_billable_to_exactly_one CHECK (
      (billable_to_type = 'subsidiary' AND company_id IS NOT NULL AND billable_to_department_id IS NULL AND billable_to_freetext_name IS NULL) OR
      (billable_to_type = 'director' AND billable_to_freetext_name IS NOT NULL AND company_id IS NULL AND billable_to_department_id IS NULL) OR
      (billable_to_type = 'dept_pool' AND billable_to_department_id IS NOT NULL AND company_id IS NULL AND billable_to_freetext_name IS NULL) OR
      (billable_to_type = 'freetext' AND billable_to_freetext_name IS NOT NULL AND company_id IS NULL AND billable_to_department_id IS NULL)));
  CREATE TABLE public.invoice_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE, line_no integer NOT NULL, description text,
    amount numeric(15,2) NOT NULL CHECK (amount > 0), category_code varchar REFERENCES public.chart_of_accounts(code),
    created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (invoice_id, line_no));
  CREATE TABLE public.period_locks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_month date NOT NULL, is_locked boolean NOT NULL DEFAULT true);
  -- Finance deletes a draft by its own grants (RLS answers who); Marketing's tables it has no grant on at all.
  GRANT SELECT, DELETE ON public.invoices TO authenticated;
  CREATE FUNCTION public.mint_invoice_no(p_period date) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
  DECLARE
    v_yyyymm TEXT := to_char(p_period, 'YYYYMM');
    v_seq INTEGER;
  BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.has_any_action(ARRAY['billing.create']) THEN RAISE EXCEPTION 'mint_invoice_no: needs Billing · Create' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('hv_invoice_no'));
    SELECT COALESCE(MAX((regexp_replace(invoice_no, '^HV-INV-\\d{6}-', ''))::int), 0) + 1 INTO v_seq
      FROM invoices WHERE invoice_no LIKE 'HV-INV-' || v_yyyymm || '-%';
    RETURN 'HV-INV-' || v_yyyymm || '-' || lpad(v_seq::TEXT, 4, '0');
  END;
  $$;
  CREATE FUNCTION public.address_compose(p_line1 text, p_line2 text, p_postcode text, p_city text, p_state text, p_country text)
  RETURNS text LANGUAGE sql IMMUTABLE AS $$
    WITH p AS (
      SELECT nullif(regexp_replace(btrim(coalesce(p_line1, '')), '\\s+', ' ', 'g'), '') AS line1,
             nullif(regexp_replace(btrim(coalesce(p_line2, '')), '\\s+', ' ', 'g'), '') AS line2,
             nullif(regexp_replace(btrim(coalesce(p_postcode, '')), '\\s+', ' ', 'g'), '') AS postcode,
             nullif(regexp_replace(btrim(coalesce(p_city, '')), '\\s+', ' ', 'g'), '') AS city,
             nullif(regexp_replace(btrim(coalesce(p_state, '')), '\\s+', ' ', 'g'), '') AS state,
             nullif(regexp_replace(btrim(coalesce(p_country, '')), '\\s+', ' ', 'g'), '') AS country
    )
    SELECT CASE
             WHEN line1 IS NULL AND line2 IS NULL AND postcode IS NULL AND city IS NULL AND state IS NULL THEN NULL
             ELSE concat_ws(', ', line1, line2, nullif(concat_ws(' ', postcode, city), ''), state, coalesce(country, 'Malaysia'))
           END
      FROM p
  $$;
  -- The tab registry's guard: closed only for the page and box the import names, when a suite says so.
  CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $$
  BEGIN
    IF current_setting('test.tab_closed', true) = 'on' AND p_pages = ARRAY['/invoices/[id]'] AND p_wants = ARRAY['billing.create'] THEN
      RAISE EXCEPTION 'Not open to you on this page — a box in your permissions is unticked' USING ERRCODE = '42501';
    END IF;
  END
  $$;
  INSERT INTO public.chart_of_accounts (code, name, type, parent_code, is_active) VALUES
    ('5030', 'Service Management Charge', 'revenue', NULL, true), ('5012', 'Revenue  - Lead Gen', 'revenue', '5030', true),
    ('5013', 'Video Shooting', 'revenue', '5030', true), ('5019', 'Design Income', 'revenue', '5030', true),
    ('3030', 'Accounts Receivable - Subs', 'asset', NULL, true), ('3033', 'AR - Carres', 'asset', '3030', true), ('3039', 'AR - Other', 'asset', '3030', true);
  ALTER TABLE public.companies ADD COLUMN ar_account_code text;
  UPDATE public.companies SET ar_account_code = '3033' WHERE short_code = 'CAR';
  CREATE FUNCTION public.ar_account_code_for(p_company_id uuid, p_department_id uuid DEFAULT NULL, p_freetext text DEFAULT NULL)
  RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $$
    SELECT COALESCE((SELECT c.ar_account_code FROM companies c WHERE c.id = p_company_id AND c.ar_account_code IS NOT NULL),
                    (SELECT a.code FROM chart_of_accounts a WHERE a.code = '3073' AND a.is_active AND p_department_id IS NOT NULL),
                    (SELECT a.code FROM chart_of_accounts a WHERE a.code = '3039' AND a.is_active), '3030');
  $$;
`

/** Of a migration that is mostly another module's, the statements about Marketing's functions alone. */
const ONLY_MARKETING = {
  '20261029200000_payment_request_approval.sql': text =>
    text.slice(text.indexOf('CREATE OR REPLACE FUNCTION pg_temp.swap_check'), text.indexOf('-- ── Who may call them')),
  // A claim's line of its task: validate-marketing-claim.mjs has the claims.
  '20261227200100_marketing_late_by_own_days.sql': text => text.replace(/SELECT pg_temp\.swap_check\('public\.payment_requests_json[^;]+;\n/, ''),
  // Its pages' tabs, its own readers and what sells; the templates' ticks and the report are validate-marketing-performance-for-all.mjs's.
  '20261227203000_marketing_performance_for_all.sql': text => [['CREATE OR REPLACE FUNCTION pg_temp.swap_check', '-- ── 2.'], ['-- ── 3.', '-- The report: in Marketing']]
    .map(([a, b]) => text.slice(text.indexOf(a), text.indexOf(b))).join('\n'),
}

/** What of a migration these suites run: the whole of it, or its Marketing statements. */
export const marketingOf = (name, text) => (ONLY_MARKETING[name] ? ONLY_MARKETING[name](text) : text)
/** Marketing's bills, its products and quotations: they stand on Finance's side. */
const ON_FINANCE = ['20261026023000_marketing_bill_import.sql', '20261113100000_marketing_quotes.sql', '20261113160000_marketing_product_wf_optional.sql',
  '20261113220000_marketing_product_begin_unlinked.sql', '20261114010000_marketing_quote_delete.sql', '20261116200000_marketing_product_builder_v2.sql',
  '20261227100000_marketing_sold_lines.sql', '20261227160000_marketing_sold_lines_after_the_month.sql', '20261227224500_marketing_sold_tab.sql',
  '20261227234500_marketing_names_and_companies.sql', '20261227234000_marketing_bills_and_their_tasks.sql',
  // Whose name it is, asked in the bills' and the products' functions too.
  '20261228041000_marketing_one_name.sql']

/** A clock that can be set, "2026-12-21 17:59" by the office: Marketing's functions read it where they read now(), and so does what its tables
 * fill in by themselves. `at.stop()`: the functions as they were, to run a migration on. */
export async function clockOf({ db, q, peek, asSystem }) {
  await asSystem()
  await db.exec(`CREATE OR REPLACE FUNCTION public.test_now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT current_setting('test.now')::timestamptz $$`)
  const at = async when => { await q(`SELECT set_config('test.now', $1, false)`, [new Date(`${when.replace(' ', 'T')}:00+08:00`).toISOString()]) }
  await at('2026-12-14 08:00')
  const defs = await peek(`SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname LIKE 'mkt%' AND p.prosrc LIKE '%now()%'`)
  for (const { def } of defs) await db.exec(def.replace(/\bnow\(\)/g, 'public.test_now()'))
  for (const { t, c } of await peek(`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'mkt%' AND column_default LIKE '%now()%'`))
    await db.exec(`ALTER TABLE public.${t} ALTER COLUMN ${c} SET DEFAULT public.test_now()`)
  at.stop = async () => {
    await asSystem()
    for (const { def } of defs) await db.exec(def)
  }
  return at
}

/** `until`: every migration up to and with that one, by its number; `before`: every one production gets before that one (CHAIN's own order); `skip`: but these (a suite that runs its own itself, twice); `finance`: false for a suite that brings a
 * Finance of its own — then nothing of Marketing's that stands on it. */
export async function marketingDb({ until = '99999999999999', before = '', skip = [], finance = true } = {}) {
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
      user_id uuid, title_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', resignation_date date, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.att_holidays(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), day date NOT NULL, name text NOT NULL,
      kind text, states text, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.app_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.users(id),
      kind text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '', ref_kind text NOT NULL, ref_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT clock_timestamp(), read_at timestamptz, data jsonb);
    CREATE TABLE public.permission_page_tabs (page text NOT NULL, tab_id text NOT NULL, PRIMARY KEY (page, tab_id));
    -- The 2990 POS's feed (20261224120000): Marketing's stories go by its switch.
    CREATE TABLE public.pos_feed_state (feed text PRIMARY KEY, key_sha256 text NOT NULL, snapshot_at timestamptz, applied_at timestamptz);
    -- The boxes of whoever is signed in (test.tabs): none set, nothing is closed to them, as to an account with no template.
    CREATE FUNCTION public.current_tabs() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.tabs', true), '')::jsonb $$;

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

  if (finance) await db.exec(FINANCE)

  const run = async name => {
    const text = await sql(name)
    try {
      await db.exec(marketingOf(name, text))
    } catch (e) {
      await db.exec('ROLLBACK').catch(() => undefined)
      throw new Error(`${name}: ${e.message}`)
    }
  }
  await run('20261023150000_file_storage_r2.sql')
  await db.exec(await functionOf('20261011220000_tabs_in_the_database.sql', 'tab_box_closed_in'))
  const out = new Set(skip)
  for (const [name, on] of Object.entries(OVER)) if (on.some(x => out.has(x))) out.add(name)
  for (const m of before ? CHAIN.slice(0, CHAIN.indexOf(before)) : CHAIN) if (m.slice(0, 14) <= until && !out.has(m) && (finance || !ON_FINANCE.includes(m))) await run(m)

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
