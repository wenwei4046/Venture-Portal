-- Production's own copies of the functions 20261226080000 changes or leans on, as pg_get_functiondef gave them on 2026-12-26
-- (validate-payment-tranches.mjs checks each by its md5). Never edited by hand.

CREATE OR REPLACE FUNCTION public.comm_close_salespeople(p_sub_department_id uuid, p_period date, p_closes jsonb, p_run_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_first DATE;
    v_taken TEXT;
    v_name  TEXT;
    v_count INTEGER;
BEGIN
    IF NOT has_scope(ARRAY['hr', 'admin']) THEN
        RAISE EXCEPTION 'Only HR or the Principal may close a salesperson''s month'
            USING ERRCODE = '42501';
    END IF;
    IF p_period IS NULL OR p_period <> DATE_TRUNC('month', p_period)::DATE THEN
        RAISE EXCEPTION 'A month is its first day, e.g. 2026-09-01';
    END IF;
    IF p_closes IS NULL OR JSONB_TYPEOF(p_closes) <> 'array' OR JSONB_ARRAY_LENGTH(p_closes) = 0 THEN
        RAISE EXCEPTION 'Say who to close';
    END IF;

    -- A month settled before the portal pays has nothing to lock.
    v_first := comm_first_paid_month(p_sub_department_id);
    IF v_first IS NOT NULL AND p_period < v_first THEN
        RAISE EXCEPTION '% was settled by hand before the portal started paying — there is nothing to close',
            TO_CHAR(p_period, 'FMMonth YYYY')
            USING ERRCODE = '23CLS';
    END IF;

    -- Already closed: say who, and close nobody.
    SELECT STRING_AGG(s.employee_name, ', ' ORDER BY s.employee_name) INTO v_taken
      FROM comm_salesperson_closes c
      JOIN hr_staff_costs s ON s.id = c.staff_id
     WHERE c.sub_department_id = p_sub_department_id
       AND c.period_month = p_period
       AND c.reopened_at IS NULL
       AND c.staff_id IN (SELECT (e->>'staff_id')::UUID FROM JSONB_ARRAY_ELEMENTS(p_closes) e);
    IF v_taken IS NOT NULL THEN
        RAISE EXCEPTION '% already closed for % — refresh the page', v_taken, TO_CHAR(p_period, 'FMMonth YYYY')
            USING ERRCODE = '23CLS';
    END IF;

    SELECT u.name INTO v_name FROM users u WHERE u.id = auth.uid();

    INSERT INTO comm_salesperson_closes (
        sub_department_id, period_month, staff_id,
        total_commission, personal_commission, override_commission, group_incentive,
        summary, statement, released_orders, deferred_orders, penalised_orders, order_ids,
        run_id, closed_by, closed_by_name)
    SELECT p_sub_department_id, p_period, (e->>'staff_id')::UUID,
           ROUND((e->>'total_commission')::NUMERIC, 2),
           ROUND((e->>'personal_commission')::NUMERIC, 2),
           ROUND((e->>'override_commission')::NUMERIC, 2),
           ROUND(COALESCE((e->>'group_incentive')::NUMERIC, 0), 2),
           e->'summary',
           NULLIF(e->'statement', 'null'::JSONB),
           COALESCE(e->'released_orders', '[]'::JSONB),
           COALESCE(e->'deferred_orders', '[]'::JSONB),
           COALESCE(e->'penalised_orders', '[]'::JSONB),
           COALESCE(ARRAY(SELECT JSONB_ARRAY_ELEMENTS_TEXT(COALESCE(e->'order_ids', '[]'::JSONB))::UUID), '{}'),
           p_run_id, auth.uid(), v_name
      FROM JSONB_ARRAY_ELEMENTS(p_closes) e;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Somebody was named twice, or closed meanwhile — refresh the page'
        USING ERRCODE = '23CLS';
END;
$function$
;

CREATE OR REPLACE FUNCTION public.comm_salesperson_closes_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
    IF OLD.reopened_at IS NOT NULL THEN
        RAISE EXCEPTION 'That close was reopened already — it is history now'
            USING ERRCODE = '23CLS';
    END IF;
    -- The only change a standing close takes is its reopening.
    IF NEW.reopened_at IS NULL
       OR ROW(NEW.sub_department_id, NEW.period_month, NEW.staff_id, NEW.total_commission,
              NEW.personal_commission, NEW.override_commission, NEW.group_incentive, NEW.summary,
              NEW.statement, NEW.released_orders, NEW.deferred_orders, NEW.penalised_orders,
              NEW.order_ids, NEW.run_id, NEW.closed_at, NEW.closed_by, NEW.closed_by_name)
          IS DISTINCT FROM
          ROW(OLD.sub_department_id, OLD.period_month, OLD.staff_id, OLD.total_commission,
              OLD.personal_commission, OLD.override_commission, OLD.group_incentive, OLD.summary,
              OLD.statement, OLD.released_orders, OLD.deferred_orders, OLD.penalised_orders,
              OLD.order_ids, OLD.run_id, OLD.closed_at, OLD.closed_by, OLD.closed_by_name) THEN
        RAISE EXCEPTION 'A closed month is locked — reopen it to change anything'
            USING ERRCODE = '23CLS';
    END IF;
    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.comm_reopen_salespeople(p_sub_department_id uuid, p_period date, p_staff_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_name  TEXT;
    v_count INTEGER;
BEGIN
    IF NOT has_scope(ARRAY['hr', 'admin']) THEN
        RAISE EXCEPTION 'Only HR or the Principal may reopen a salesperson''s month'
            USING ERRCODE = '42501';
    END IF;
    IF p_staff_ids IS NULL OR CARDINALITY(p_staff_ids) = 0 THEN
        RAISE EXCEPTION 'Say who to reopen';
    END IF;

    SELECT u.name INTO v_name FROM users u WHERE u.id = auth.uid();

    UPDATE comm_salesperson_closes
       SET reopened_at      = NOW(),
           reopened_by      = auth.uid(),
           reopened_by_name = v_name
     WHERE sub_department_id = p_sub_department_id
       AND period_month = p_period
       AND staff_id = ANY (p_staff_ids)
       AND reopened_at IS NULL;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.comm_close_sync_payroll()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_close    comm_salesperson_closes%ROWTYPE := NEW;
    v_row      hr_monthly_payroll%ROWTYPE;
    v_has_row  BOOLEAN;
    v_name     TEXT;
    v_total    NUMERIC(15,2);
    v_standing INTEGER;
    v_run      UUID;
    v_delta    JSONB;
    v_falls    TEXT;
    v_context  TEXT := coalesce(current_setting('app.revenue_commission_write', true), '');
    v_clash    TEXT;
BEGIN
    -- Only a new standing close, or its reopening.
    IF TG_OP = 'UPDATE' AND NOT (OLD.reopened_at IS NULL AND NEW.reopened_at IS NOT NULL) THEN
        RETURN NULL;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('commission_payroll:' || v_close.period_month::TEXT));
    SELECT employee_name INTO v_name FROM hr_staff_costs WHERE id = v_close.staff_id;
    v_name := coalesce(v_name, 'This salesperson');

    IF payroll_month_closed(v_close.period_month) THEN
        RAISE EXCEPTION 'Payroll for % is closed for good — % cannot be % there',
            to_char(v_close.period_month, 'FMMonth YYYY'), v_name,
            CASE WHEN TG_OP = 'INSERT' THEN 'closed' ELSE 'reopened' END USING ERRCODE = '23CLS';
    END IF;

    SELECT * INTO v_row FROM hr_monthly_payroll
     WHERE staff_id = v_close.staff_id AND period_month = v_close.period_month FOR UPDATE;
    v_has_row := FOUND;

    IF v_has_row AND v_row.status IN ('submitted', 'paid') THEN
        RAISE EXCEPTION '%''s % pay is already with Finance. Right-click them on HR › Payroll (Resubmit or Second payroll) first, then % them here',
            v_name, to_char(v_close.period_month, 'FMMonth YYYY'),
            CASE WHEN TG_OP = 'INSERT' THEN 'close' ELSE 'reopen' END USING ERRCODE = '23CLS';
    END IF;
    IF v_has_row AND v_row.source = 'imported' THEN
        RAISE EXCEPTION '%''s % payroll was imported from InfoTech — resolve that row on HR › Payroll before closing them here',
            v_name, to_char(v_close.period_month, 'FMMonth YYYY') USING ERRCODE = '23CLS';
    END IF;

    -- The bills this close pays.
    IF TG_OP = 'INSERT' THEN
        IF jsonb_array_length(v_close.released_orders) > 0 THEN
            SELECT r.order_no INTO v_clash
              FROM jsonb_array_elements(v_close.released_orders) o
              JOIN comm_order_releases r ON r.order_no = o->>'order_no'
               AND r.sub_department_id = v_close.sub_department_id
             LIMIT 1;
            IF v_clash IS NOT NULL THEN
                RAISE EXCEPTION 'Bill % was already paid in an earlier month — refresh Comm Cal and close % again',
                    v_clash, v_name USING ERRCODE = '23CLS';
            END IF;
            v_run := comm_month_run_for_releases(v_close.sub_department_id, v_close.period_month);
            INSERT INTO comm_order_releases (sub_department_id, order_no, run_id, staff_id, period_month,
                                             order_period_month, product_revenue)
            SELECT v_close.sub_department_id, o->>'order_no', v_run, (o->>'staff_id')::UUID,
                   v_close.period_month, (o->>'order_period_month')::DATE,
                   coalesce((o->>'product_revenue')::NUMERIC, 0)
              FROM jsonb_array_elements(v_close.released_orders) o;
        END IF;
    ELSE
        DELETE FROM comm_order_releases r
         USING jsonb_array_elements(OLD.released_orders) o
         WHERE r.sub_department_id = OLD.sub_department_id
           AND r.order_no = o->>'order_no'
           AND r.period_month = OLD.period_month
           AND r.staff_id = (o->>'staff_id')::UUID;
    END IF;

    v_total := comm_standing_close_total(v_close.staff_id, v_close.period_month);
    SELECT count(*) INTO v_standing FROM comm_salesperson_closes
     WHERE staff_id = v_close.staff_id AND period_month = v_close.period_month AND reopened_at IS NULL;

    PERFORM set_config('app.payroll_lifecycle', 'revenue_close', true);
    IF NOT v_has_row THEN
        IF TG_OP = 'UPDATE' THEN
            PERFORM set_config('app.payroll_lifecycle', '', true);
            RETURN NULL;
        END IF;
        PERFORM set_config('app.revenue_commission_write', 'sync', true);
        INSERT INTO hr_monthly_payroll (staff_id, period_month, basic_salary, commission_synced_amount,
                                        source, status, created_by)
        SELECT v_close.staff_id, v_close.period_month, s.basic_salary, v_total, 'commission', 'draft', auth.uid()
          FROM hr_staff_costs s WHERE s.id = v_close.staff_id
        RETURNING * INTO v_row;
        PERFORM set_config('app.revenue_commission_write', v_context, true);
    ELSE
        -- The commission moves only on a draft row.
        IF v_row.status = 'completed' THEN
            UPDATE hr_monthly_payroll SET status = 'draft', completed_at = NULL, completed_by = NULL
             WHERE id = v_row.id;
        END IF;
        IF v_row.commission_synced_amount IS DISTINCT FROM v_total OR v_row.source <> 'commission' THEN
            PERFORM set_config('app.revenue_commission_write', 'sync', true);
            UPDATE hr_monthly_payroll
               SET commission_synced_amount = v_total, source = 'commission'
             WHERE id = v_row.id;
            PERFORM set_config('app.revenue_commission_write', v_context, true);
        END IF;
    END IF;

    -- A new close completes the person; a reopen leaves them a draft.
    IF TG_OP = 'INSERT' AND v_standing > 0 THEN
        v_delta := payroll_row_delta('staff', v_row.id);
        IF (v_delta->>'lines')::INT > 0 THEN
            SELECT string_agg(payroll_money_label(k), ', ') INTO v_falls
              FROM jsonb_array_elements_text(v_delta->'falls') k;
            IF v_falls IS NOT NULL THEN
                RAISE EXCEPTION '%''s resubmit can only add to what was sent — % went down', v_name, v_falls
                    USING ERRCODE = '23CLS';
            END IF;
            IF NOT (v_delta->>'rises')::BOOLEAN THEN
                UPDATE hr_monthly_payroll
                   SET status = payroll_row_settled_status('staff', v_row.id, v_close.period_month)::hr_monthly_payroll_status,
                       topup_opened_at = NULL, topup_opened_by = NULL
                 WHERE id = v_row.id;
                PERFORM set_config('app.payroll_lifecycle', '', true);
                RETURN NULL;
            END IF;
        END IF;
        UPDATE hr_monthly_payroll
           SET status = 'completed', completed_at = v_close.closed_at, completed_by = v_close.closed_by
         WHERE id = v_row.id;
    END IF;
    PERFORM set_config('app.payroll_lifecycle', '', true);
    RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.comm_standing_close_total(p_staff_id uuid, p_period date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT coalesce(sum(total_commission), 0)
      FROM comm_salesperson_closes
     WHERE staff_id = p_staff_id AND period_month = p_period AND reopened_at IS NULL;
$function$
;

CREATE OR REPLACE FUNCTION public.conts_sales_rows(p_sub_department uuid, p_docs text[])
 RETURNS TABLE(doc_no text, sub_department_id uuid, brand text, order_id uuid, so_date date, month date, customer text, project text, total numeric, paid numeric, balance numeric, plan jsonb, payments jsonb, first_due numeric, first_in boolean, paid_up boolean, first_paid_on date, fully_paid_on date, stopped text, seller_id uuid, seller_name text, holders jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  select o.doc_no, f.sub_department_id, conts_side_brand(o.side), b.id, o.so_date, coalesce(b.period_month, date_trunc('month', o.so_date)::date), o.customer, o.project_name, o.total::numeric, o.paid::numeric, o.balance::numeric,
         o.plan, o.payments, o.first_due::numeric, o.first_in, o.paid_up, o.first_paid_on, o.fully_paid_on, w.why, coalesce(b.staff_id, s.staff_id), coalesce(h.employee_name, s.name),
         coalesce(case when exists (select 1 from sales_order_shares x where x.order_id = b.id) then (
                    select jsonb_agg(jsonb_build_object('id', p.staff_id, 'name', coalesce(ph.employee_name, ''), 'part', p.part) order by (p.staff_id = p.owner_staff_id) desc, ph.employee_name, p.staff_id)
                      from sales_order_parts(array[b.id]) p left join hr_staff_costs ph on ph.id = p.staff_id) end,
                  jsonb_build_array(jsonb_build_object('id', coalesce(b.staff_id, s.staff_id), 'name', coalesce(h.employee_name, s.name), 'part', 1)))
    from conts_orders o
    join conts_order_feeds f on f.side = o.side
    join conts_salespeople s on s.erp_id = o.erp_salesperson_id
    left join sales_orders b on b.order_no = o.doc_no and b.source = 'conts_erp'
    left join hr_staff_costs h on h.id = coalesce(b.staff_id, s.staff_id)
    cross join lateral (select conts_order_why_out(o, f, s.staff_id) as why) w
   where (p_sub_department is null or f.sub_department_id = p_sub_department) and (p_docs is null or o.doc_no = any (p_docs)) and b.excluded_reason is null
     and (w.why is null or (not o.gone and (o.on_hold or upper(o.status) in ('CANCELLED', 'ON_HOLD')) and conts_order_not_ours(o, f, s.staff_id) is null));
end $function$
;

CREATE OR REPLACE FUNCTION public.member_conts_orders(p_sub_department uuid, p_staff uuid DEFAULT NULL::uuid, p_whole boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_scheme uuid; v_who uuid; v_brand text; v_reach record;
begin
  if p_whole then v_scheme := member_principal_department_scheme(p_sub_department);
  elsif p_staff is not null then v_scheme := member_principal_context(p_staff, p_sub_department); v_who := p_staff;
  else v_scheme := member_insight_scheme(p_sub_department); v_who := member_staff_id();
  end if;
  select conts_side_brand(f.side) into v_brand from conts_order_feeds f where f.sub_department_id = p_sub_department;
  if not found then return null; end if;
  select * into v_reach from conts_link_reach(v_brand);
  return (
    with held as materialized (
      select r.*, array(select (h ->> 'id')::uuid from jsonb_array_elements(r.holders) h) as who from conts_sales_rows(p_sub_department, null) r
    ), seen as (
      select array_agg(x.id) as ids from (select distinct unnest(held.who) as id from held) x where p_whole or x.id = v_who or member_team_has(v_scheme, v_who, x.id)
    )
    select jsonb_build_object(
      'syncedAt', (select y.finished_at from conts_order_sync y where y.id),
      'orders', coalesce((select jsonb_agg(jsonb_build_object(
          'doc', r.doc_no, 'id', r.order_id, 'date', r.so_date, 'month', to_char(r.month, 'YYYY-MM'), 'customer', r.customer, 'project', r.project, 'total', r.total, 'paid', r.paid, 'balance', r.balance,
          'steps', coalesce((select jsonb_agg(jsonb_build_object('label', p ->> 'label', 'bp', (p ->> 'bp')::numeric, 'amount', (p ->> 'amount')::numeric, 'paid', (p ->> 'paid')::numeric,
                                                                'waiting', (p ->> 'waiting')::numeric, 'received', coalesce((p ->> 'received')::boolean, false)) order by (p ->> 'seq')::integer)
                               from jsonb_array_elements(r.plan) p where (p ->> 'amount')::numeric > 0), '[]'::jsonb),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('on', p ->> 'on', 'amount', (p ->> 'amount')::numeric) order by p ->> 'on') from jsonb_array_elements(r.payments) p), '[]'::jsonb),
          'firstIn', r.first_in, 'firstOn', r.first_paid_on, 'paidUp', r.paid_up, 'fullOn', r.fully_paid_on, 'stopped', r.stopped,
          'seller', jsonb_build_object('id', r.seller_id, 'name', r.seller_name), 'holders', r.holders,
          'chat', case when l.contact_id is not null then jsonb_build_object('contact', l.contact_id, 'by', l.linked_by_name, 'at', l.linked_at) end,
          'canLink', v_reach.everybody or r.who && v_reach.staff) order by r.so_date desc, r.doc_no desc)
        from held r cross join seen left join conts_order_chats l on l.doc_no = r.doc_no where r.who && seen.ids), '[]'::jsonb)));
end $function$
;

CREATE OR REPLACE FUNCTION public.comm_first_paid_month(p_sub_department_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT first_paid_month FROM comm_cutovers WHERE sub_department_id = p_sub_department_id;
$function$
;
