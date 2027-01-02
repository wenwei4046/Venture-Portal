-- OPENING THE REVENUE APP ASKS LESS (2027-01-02, the database's lightening — Loo, told that Today asks 31 times: "for open today can
-- make it lesser?", then "do it"). No figure changes, and nobody sees more or less.
--
-- Nothing is decided in either function below: each puts questions that were asked side by side, every one on a connection of its own,
-- into one. A connection is some 26 MB of a database that has 1.8 GB.

-- ── 1. My income: what stands beside the engine, for one person's month ──
-- It was ten reads: the sub-department's cutover and scheme, the person's close, payroll, pay lines, record and paid runs, and where
-- else they were closed, sit or direct. The live months' kept answers (commission_month_kept, mig 20270103080000) come with it, so a
-- month nothing of which changed is told here, and one that has to be worked out carries the stamp it may be kept under: taken, as
-- before, ahead of everything the engine reads.
--
-- One person's salary and payroll are in it: the server's alone, which asks first whose month the caller may read
-- (member_income_context, under the caller's own session, as before).
CREATE OR REPLACE FUNCTION public.member_income_facts(p_sub_department uuid, p_month date, p_staff uuid, p_build text, p_tables text[], p_functions text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_last       date := (p_month + interval '1 month' - interval '1 day')::date;
  v_first_paid date;
  v_close      jsonb;
  v_live       uuid[];
  v_sub        uuid;
  v_kept       jsonb := '{}'::jsonb;
BEGIN
  v_first_paid := (SELECT c.first_paid_month FROM public.comm_cutovers c WHERE c.sub_department_id = p_sub_department);
  v_close := (SELECT to_jsonb(x) FROM (
    SELECT c.closed_at, c.summary, c.statement, c.deferred_orders, c.staff_id, c.period_month, c.payout_parts
      FROM public.comm_salesperson_closes c
     WHERE c.sub_department_id = p_sub_department AND c.period_month = p_month AND c.staff_id = p_staff AND c.reopened_at IS NULL) x);
  -- Where else they sit or direct that month and were not closed: payroll pays every sub-department's commission in one row.
  v_live := ARRAY(
    SELECT s.sub_department_id FROM public.comm_schemes s
     WHERE s.is_active AND s.effective_to IS NULL AND s.sub_department_id <> p_sub_department
       AND (EXISTS (SELECT 1 FROM public.comm_hierarchy h WHERE h.scheme_id = s.id AND h.staff_id = p_staff
                       AND h.effective_from <= v_last AND (h.effective_to IS NULL OR h.effective_to >= p_month))
            OR EXISTS (SELECT 1 FROM public.comm_director_pay d WHERE d.scheme_id = s.id AND d.staff_id = p_staff))
       AND NOT EXISTS (SELECT 1 FROM public.comm_salesperson_closes c WHERE c.sub_department_id = s.sub_department_id
                          AND c.staff_id = p_staff AND c.period_month = p_month AND c.reopened_at IS NULL)
     GROUP BY s.sub_department_id ORDER BY s.sub_department_id);
  -- This sub-department's live month too, unless the close stands for it. A month from before the portal paid is always the engine's.
  IF v_close IS NULL OR to_char(p_month, 'YYYY-MM') < to_char(v_first_paid, 'YYYY-MM') THEN
    v_live := p_sub_department || v_live;
  END IF;
  FOREACH v_sub IN ARRAY v_live LOOP
    BEGIN
      v_kept := v_kept || jsonb_build_object(v_sub, public.commission_month_kept(v_sub, p_month, p_build, p_tables, p_functions, p_staff));
    EXCEPTION WHEN OTHERS THEN
      -- Not told: worked out as if nothing were kept, and not kept either.
      RAISE WARNING 'member_income_facts: commission_month_kept() raised %', SQLSTATE;
    END;
  END LOOP;
  RETURN jsonb_build_object(
    'firstPaid', v_first_paid,
    'close', v_close,
    'scheme', (SELECT to_jsonb(x) FROM (
      SELECT s.enable_kpi, s.enable_margin_incentive, s.margin_penalty_from, s.enable_override, s.enable_group_incentive
        FROM public.comm_schemes s WHERE s.sub_department_id = p_sub_department AND s.is_active AND s.effective_to IS NULL) x),
    'staff', (SELECT to_jsonb(x) FROM (
      SELECT h.basic_salary, h.hire_date, h.resignation_date, h.epf_category, h.socso_category, h.pcb_category, h.children_count,
             h.is_epf_exempt, h.tax_mode, h.withholding_rate
        FROM public.hr_staff_costs h WHERE h.id = p_staff) x),
    'payroll', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.period_month DESC) FROM (
      SELECT m.period_month, m.status, m.basic_salary, m.commission_amount, m.gross, m.net, m.statutory_allowance, m.non_statutory_allowance,
             m.ot_amount, m.deduction_amount, m.skbbk_amount, m.prorata_days_worked, m.prorata_days_in_month, m.epf_er, m.epf_ee,
             m.socso_er, m.socso_ee, m.eis_er, m.eis_ee, m.pcb, m.commission_adjustment_amount
        FROM public.hr_monthly_payroll m WHERE m.staff_id = p_staff ORDER BY m.period_month DESC LIMIT 13) x), '[]'::jsonb),
    -- Two that share a place stand as HR put them in.
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', l.kind, 'description', l.description, 'amount', l.amount) ORDER BY l.sort_order, l.created_at, l.id)
        FROM public.revenue_pay_lines l WHERE l.staff_id = p_staff AND l.period_month = p_month), '[]'::jsonb),
    'runs', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.period_month DESC) FROM (
      SELECT r.period_month, r.paid_at FROM public.payroll_runs r WHERE r.paid_at IS NOT NULL ORDER BY r.period_month DESC LIMIT 13) x), '[]'::jsonb),
    'closedElsewhere', coalesce((SELECT jsonb_agg(jsonb_build_object('sub', c.sub_department_id, 'name', d.name, 'amount', c.total_commission) ORDER BY c.sub_department_id)
        FROM public.comm_salesperson_closes c LEFT JOIN public.comm_sub_departments d ON d.id = c.sub_department_id
       WHERE c.staff_id = p_staff AND c.period_month = p_month AND c.reopened_at IS NULL AND c.sub_department_id <> p_sub_department), '[]'::jsonb),
    'liveElsewhere', coalesce((SELECT jsonb_agg(jsonb_build_object('sub', s.id, 'name', d.name) ORDER BY s.id)
        FROM unnest(v_live) AS s(id) LEFT JOIN public.comm_sub_departments d ON d.id = s.id WHERE s.id <> p_sub_department), '[]'::jsonb),
    'kept', v_kept);
END
$function$;

REVOKE ALL ON FUNCTION public.member_income_facts(uuid, date, uuid, text, text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_income_facts(uuid, date, uuid, text, text[], text[]) TO service_role;
COMMENT ON FUNCTION public.member_income_facts(uuid, date, uuid, text, text[], text[]) IS 'My income: what stands beside the commission engine for one person''s month, and the months kept. The server''s, after member_income_context().';

-- ── 2. What the app opens on ──
-- Five questions, each asking who is calling for itself as it did when it was asked apart: the lite snapshot, the bell, whether the login
-- is a person's own, the share requests and the Not my order requests. One that refuses closes its own part and no other; the
-- snapshot's refusal comes in its own words, which the app shows. INVOKER and without an argument: it answers for the caller alone.
CREATE OR REPLACE FUNCTION public.member_opening()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb;
BEGIN
  BEGIN
    v := jsonb_build_object('snapshot', public.member_data_snapshot(false));
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('refused', SQLERRM);
  END;
  BEGIN
    v := v || jsonb_build_object('notices', public.notifications_mine(50));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'member_opening: notifications_mine() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('personal', public.my_login_is_personal());
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'member_opening: my_login_is_personal() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('shares', public.member_share_requests());
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'member_opening: member_share_requests() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('notMine', public.member_not_mine_requests());
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'member_opening: member_not_mine_requests() raised %', SQLSTATE;
  END;
  RETURN v;
END
$function$;

REVOKE ALL ON FUNCTION public.member_opening() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.member_opening() TO authenticated;
COMMENT ON FUNCTION public.member_opening() IS 'The Revenue app''s open in one question, for the signed-in member: the lite snapshot, the bell, whether the login is their own, and their share and Not my order requests.';
