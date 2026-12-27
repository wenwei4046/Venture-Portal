// The payment requests on Marketing's database, as production has them (2026-12-27), for the suites of Marketing's Claim
// (validate-marketing-claim.mjs, validate-payment-requests-edited.mjs): what they stand on — Treasury, the Bank tick, the
// vouchers and invoices, the headcount — stands in, then every migration of theirs before Marketing asked what one was for
// runs verbatim, in its order. No live I/O.
import { id, marketingDb, S, sql, U } from './marketing-db.mjs'

export const [MKT, FIN_DEPT, HR_DEPT, DIR_DEPT, VENTURE] = [id(201), id(202), id(203), id(204), id(205)]
const [MANAGER, STAFF, VIEWER] = [id(301), id(302), id(303)]
export const FINANCE = ['treasury.view', 'treasury.create', 'treasury.void', 'treasury.approve', 'billing.create']
/** Marketing's people as their templates tick them. */
export const PIC = ['marketing.view', 'marketing.edit', 'claims.view:own', 'claims.create:own']
export const HEAD = ['marketing.view', 'marketing.create', 'marketing.edit', 'marketing.manage', 'claims.view:own', 'claims.view:dept', 'claims.create:own', 'claims.approve:dept']
/** One paid by a transfer: its name, its bank, its account. */
export const PRINT = ['Bright Print', 'CIMB Bank', '8001234567']

export async function claimDb() {
  const m = await marketingDb({ finance: false })
  const { db, q, one, as, asSystem, refuses } = m
  // What they stand on, as production has it.
  await asSystem()
  await db.exec(`ALTER TYPE public.payment_voucher_status ADD VALUE IF NOT EXISTS 'voided'`)
  await db.exec(`
    -- Treasury is a key in production; here it goes with the action. The Bank tick is asked for by its name.
    CREATE OR REPLACE FUNCTION public.has_perm(p_key text) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT p_key = 'treasury' AND public.has_any_action(ARRAY['treasury.view']) $$;
    CREATE FUNCTION public.sees_sensitive(p_field text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.has_any_action(ARRAY['see.' || p_field]) $$;
    CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE sql STABLE AS $$ SELECT $$;
    CREATE TABLE public.permission_table_reads (table_name text PRIMARY KEY, actions text[] NOT NULL);
    CREATE FUNCTION public.permission_reads_guard(p_table text) RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$;
    CREATE TABLE public.permission_tab_cells (tab_id text NOT NULL, action text NOT NULL, cell text NOT NULL, PRIMARY KEY (tab_id, action, cell));
    CREATE TABLE public.permission_template_tabs (template_id uuid NOT NULL, tab_id text NOT NULL, action text NOT NULL, PRIMARY KEY (template_id, tab_id, action));
    CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
    CREATE TABLE public.access_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, resource_type text, resource_id text, action text, metadata jsonb,
      created_at timestamptz NOT NULL DEFAULT now());
    ALTER TABLE public.permission_templates ADD COLUMN key text UNIQUE, ADD COLUMN version integer NOT NULL DEFAULT 1, ADD COLUMN updated_at timestamptz;
    ALTER TABLE public.permission_template_grants ADD COLUMN scope text, ADD PRIMARY KEY (template_id, function_key, action);
    ALTER TABLE public.departments ADD COLUMN billing_mode_key text, ADD COLUMN is_internal boolean NOT NULL DEFAULT false;
    ALTER TABLE public.hr_staff_costs ADD COLUMN bank_name text, ADD COLUMN bank_account_no text;
    ALTER TABLE public.payment_vouchers ADD COLUMN voucher_no text, ADD COLUMN direction text NOT NULL DEFAULT 'debit', ADD COLUMN payment_date date,
      ADD COLUMN executed_at timestamptz, ADD COLUMN reference_type text, ADD COLUMN created_by uuid, ADD COLUMN amount numeric(15,2), ADD COLUMN payee_name text;
    CREATE TABLE public.payment_voucher_sources (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), voucher_id uuid NOT NULL, pool text, account_code text, amount numeric);
    CREATE TYPE public.billing_mode AS ENUM ('marketing_project', 'hr_attribution', 'finance_attribution', 'venture_attribution');
    CREATE TYPE public.billable_to_kind AS ENUM ('subsidiary', 'dept_pool');
    CREATE TABLE public.invoices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_no text, period_month date, billing_mode public.billing_mode, category_code text,
      base_amount numeric, total_amount numeric, status text NOT NULL DEFAULT 'draft', invoice_date date, due_date date, description text, reference_no text, created_by uuid,
      billable_to_type public.billable_to_kind, company_id uuid, billable_to_department_id uuid);
    CREATE TABLE public.invoice_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL, line_no integer NOT NULL, description text, amount numeric NOT NULL,
      category_code text);
    CREATE FUNCTION public.mint_invoice_no(p_period date) RETURNS text LANGUAGE sql AS $$ SELECT 'HV-INV-X' $$;
    CREATE TABLE public.period_locks (period_month date PRIMARY KEY, is_locked boolean NOT NULL DEFAULT true);
    CREATE TABLE public.alloc_staff (id uuid PRIMARY KEY, name text, status text NOT NULL DEFAULT 'active');
    CREATE TABLE public.alloc_staff_splits (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid NOT NULL, company_id uuid, department_id uuid, pct numeric NOT NULL);
    CREATE TABLE public.alloc_staff_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_month date NOT NULL, staff_id uuid, status text NOT NULL, company_id uuid,
      department_id uuid, pct numeric NOT NULL);
    CREATE TABLE public.alloc_company_settings (company_id uuid PRIMARY KEY, enabled boolean NOT NULL DEFAULT true);
    -- The stand-in answers another type than the function it stands for.
    DROP FUNCTION public.payment_requests_waiting_count();
    -- Production's own (20261011180000): who is told, but whoever does it.
    CREATE FUNCTION public.notify_people(p_users uuid[], p_kind text, p_title text, p_body text, p_ref_kind text, p_ref_id text)
    RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
    BEGIN
      INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id)
      SELECT u.id, p_kind, left(p_title, 200), left(coalesce(p_body, ''), 400), p_ref_kind, p_ref_id
        FROM public.users u
       WHERE u.id IN (SELECT DISTINCT x FROM unnest(p_users) x WHERE x IS NOT NULL)
         AND u.is_active
         AND u.id IS DISTINCT FROM auth.uid();
    END
    $$;

    INSERT INTO public.permission_templates (id, name, key) VALUES ('${id(401)}', 'Marketing · Manager', 'mkt_manager'), ('${id(402)}', 'Marketing · Staff', 'mkt_staff');
    INSERT INTO public.permission_template_tabs VALUES ('${id(401)}', 'mkt.my_claims', 'view'), ('${id(402)}', 'mkt.my_claims', 'view');
    UPDATE public.titles SET template_id = '${id(401)}' WHERE id = '${MANAGER}';
    UPDATE public.titles SET template_id = '${id(402)}' WHERE id IN ('${STAFF}', '${VIEWER}');
    UPDATE public.departments SET billing_mode_key = 'marketing_project' WHERE id = '${MKT}';
    UPDATE public.departments SET billing_mode_key = 'finance_attribution' WHERE id = '${FIN_DEPT}';
    INSERT INTO public.departments (id, name, segment_key, billing_mode_key, is_internal) VALUES ('${HR_DEPT}', 'HR', 'hr', 'hr_attribution', false),
      ('${DIR_DEPT}', 'Director', 'director', NULL, false), ('${VENTURE}', 'Venture Office', NULL, NULL, true);
    UPDATE public.hr_staff_costs SET bank_name = 'Maybank', bank_account_no = '5140-1234 0009' WHERE id = '${S.mei}';
    UPDATE public.hr_staff_costs SET bank_name = 'CIMB Bank', bank_account_no = '8009 1187' WHERE id = '${S.josiah}';
  `)
  for (const name of ['20261029180000_payment_requests', '20261029200000_payment_request_approval', '20261106100000_claim_pay_to', '20261109120000_voucher_pay_into',
    '20261112210000_claim_who_bears', '20261203071700_bill_back_mode_follows_pool', '20261204050459_request_split_by_headcount']) {
    await asSystem()
    await db.exec(await sql(`${name}.sql`))
  }

  // How one is written: a file up in the bucket first, then the request on it.
  let files = 0
  const upload = async (user, name = 'Receipt.pdf') => {
    await asSystem()
    const path = `${user}/${id(7000 + files++)}/${name}`
    await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('payment-request-files', $1, '{"size": 900, "mimetype": "application/pdf"}')`, [path])
    return { path, name, contentType: 'application/pdf', size: 900 }
  }
  const claim = (what, amount, more = {}) => ({ kind: 'claim', payTo: { salary: true }, items: [{ description: what, amount: String(amount) }], shares: [], files: [], removeFiles: [], ...more })
  const payment = (what, amount, [name, bank, accountNo], more = {}) => ({ kind: 'direct_pay', supplier: { name, bank, accountNo }, items: [{ description: what, amount: String(amount) }], shares: [], files: [], removeFiles: [], ...more })
  const save = async (user, actions, request, data, submit = false) => {
    await as(user, actions)
    return one('SELECT public.payment_request_save($1, $2::jsonb, $3)', [request, JSON.stringify(data), submit])
  }
  const saveNo = async (user, actions, request, data, submit, pattern, what) => {
    await as(user, actions)
    await refuses('SELECT public.payment_request_save($1, $2::jsonb, $3)', [request, JSON.stringify(data), submit], pattern, what)
  }
  return { ...m, upload, claim, payment, save, saveNo }
}
