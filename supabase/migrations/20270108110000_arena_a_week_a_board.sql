-- ============================================================================
-- 20270108110000_arena_a_week_a_board.sql
-- An Arena board is one Monday–Sunday week of a fair, seven days at most (2027-01-02).
-- ============================================================================
--
-- The user, of the Highest Fair Record: "我们是 by 星期的 … 星期一到星期日。当然我们是跟着 Fair 啦，所以如果像那种 Solo Fair
-- 本身跨星期的话，它那个成绩其实是计算 by week 的。要不然就有点不公平啊：其他人 … 只有 3 天，顶到天 4 天".
--
-- 20261114110000 gave a booth open several weekends a board a weekend, and left the days after the last one — a Monday to
-- a Thursday, no weekend of their own — on the last weekend's board. 2990s' standing booth at Penang Waterfront closed on
-- Thursday 31 December, so its last board ran eleven days, 21–31 Dec: ZACK's record there, RM 72,680, stood fourth of
-- everybody against fairs of three and four days.
--
-- Now those days are a week of their own (28–31 Dec beside 21–27 Dec), named by its Friday as every week is. A fair whose
-- days come to seven or fewer stays whole, whatever weekday it ends on: Friday to Monday is one fair. By the days alone,
-- never by the ERP's event type — it calls that very booth an exhibition, not a solo.
--   * One booth a week scores, as before. A week of last days scores for whoever has no other booth that Monday–Sunday
--     week; somebody listed at the next weekend's fair scores there, and is ranked on the last days with no points.
--   * Listed at two booths on the last weekend (ETHAN: Penang and The Starling), the one that scores is the one they wrote
--     the most bills at in that week — the last days' bills no longer choose it.
--   * BRAND WEEKS AND CLAIMS DO NOT MOVE (the user, 2026-11-14: "nvm mantian this"): a fair's last days are still claimed
--     with its last weekend. member_erp_brand_weeks is untouched, the history's `weeks` are as they were, and the two
--     readers that decide or show a claim's booth ask for the fairs unsplit (p_by_week => false).
--
-- member_arena_booth_history_for_staff(sub, scheme, by_week) is production's body (md5 1b0a242f…, = 20261114110000's) with
-- the changes marked 20270108110000 in it; the two-argument one the Arena calls asks for it by week. Its readers
-- (arena_booths_kept, member_arena_booth_history and its two twins) do not change; the kept copies are worked out again by
-- themselves, a function of ours having changed.
--
-- Rollback, in words: re-apply 20261114110000's function (two arguments), swap the two readers' calls back, and leave the
-- three-argument one, which nothing then asks.
--
-- PGlite: tests/member-sql/validate-arena-a-week-a-board.mjs (production's bodies, this migration verbatim, twice).

BEGIN;

CREATE TEMP TABLE arena_week_board_fns (proc text PRIMARY KEY, written_from text, makes text NOT NULL) ON COMMIT DROP;
INSERT INTO arena_week_board_fns VALUES
  ('public.member_arena_booth_history_for_staff(uuid, uuid, boolean)', NULL, '9661bd0b371192c6781a8bd54c350bce'),
  ('public.member_arena_booth_history_for_staff(uuid, uuid)', '1b0a242f00643f9974e6ce3344160422', 'dc622509bfc771143b2961156cb581c0'),
  ('public.member_claim_brand_week(uuid, uuid, date)', 'c3f63780bab4312fd8efdd83c0042f8e', '284d1faac40ec95d094d508c0a3c2857'),
  ('public.member_admin_brand_weeks(uuid, text)', 'da8a1cca264f11028e8b4c08cb8e1956', '797dc63c5eaf78e31424ab7ae4c55e1e');

-- Production's bodies, or this migration's own once it has run — else nothing is touched.
DO $$
DECLARE
  v_fn  record;
  v_md5 text;
BEGIN
  FOR v_fn IN SELECT * FROM arena_week_board_fns ORDER BY proc LOOP
    SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = to_regprocedure(v_fn.proc);
    IF v_md5 IS DISTINCT FROM v_fn.written_from AND v_md5 IS DISTINCT FROM v_fn.makes THEN
      RAISE EXCEPTION '% is md5 %, not the body this migration was written from', v_fn.proc, coalesce(v_md5, '(not there)');
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.member_arena_booth_history_for_staff(p_sub_department uuid, p_scheme uuid, p_by_week boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  -- (20261107235500) The bills are member_order_facts' — the old bills topped up out of them already.
  v_current date:=date_trunc('month',v_today)::date;
  -- The brand weeks the app shows (My brand weeks, Today, the claim form): this
  -- month's weekends and the two months' before — the month still being worked
  -- can be two back early in a month.
  v_weeks_from date:=(date_trunc('month',v_today)-interval '2 months')::date;
  v_weeks_until date:=(date_trunc('month',v_today)+interval '1 month')::date;
  v_result jsonb;
BEGIN
  WITH roster AS (
    SELECT DISTINCT s.id,s.employee_name AS name FROM comm_hierarchy h
    JOIN hr_staff_costs s ON s.id=h.staff_id
    LEFT JOIN titles t ON t.id=h.title_id LEFT JOIN titles st ON st.id=s.title_id
    WHERE h.scheme_id=p_scheme AND s.status='active'
      AND h.effective_from<=v_today AND (h.effective_to IS NULL OR h.effective_to>=v_today)
      AND NOT coalesce(t.is_department_head,false) AND NOT coalesce(st.is_department_head,false)
  ), order_facts AS (
    -- (20261107235500) Each holder's part of each bill, counted as its commission is — member_order_facts' reading:
    -- every bill up to this month, its deposit, its KPI items off, a shared bill in its holders' parts, a part a margin
    -- penalty cuts by as much — for a holder on the roster, with the bill's fair, the booth it was picked at and its own
    -- brand. owner: the salesperson it is written on — a week's booth is guessed from the bills a seller wrote.
    SELECT f.order_id AS id,f.staff_id,so.fair_event_id,f.cleared,f.revenue,
      so.staff_id IS NOT DISTINCT FROM f.staff_id AS owner,
      -- The booth the salesperson picked in the ERP, while that pick is the
      -- bill's fair (lib/exhibitions.ts boothOf + brandCodeFor).
      CASE WHEN so.fair_source='erp' AND coalesce(x.fair->>'status','')<>'cancelled'
                AND nullif(btrim(x.fair->>'brand'),'') IS NOT NULL
           THEN coalesce(erp_sync_brand_code(x.fair->>'brand'),
                         upper(regexp_replace(btrim(x.fair->>'brand'),'\s+',' ','g'))) END AS booth_pick,
      nullif(btrim(so.brand_code),'') AS own_brand,
      -- (20261114110000) What says the day it was sold: the day of the fair the ERP names, and its order date.
      x.fair->>'fairDate' AS fair_day,so.order_date
    FROM public.member_order_facts(p_scheme,NULL,NULL) f
    JOIN sales_orders so ON so.id=f.order_id
    -- (20261114110000) The ERP's fair on the bill, read out of the document once — not once a field.
    CROSS JOIN LATERAL (SELECT so.raw->'fair' AS fair OFFSET 0) x
    WHERE f.staff_id IN (SELECT id FROM roster)
  ), fairs AS (
    -- (20261114110000) Every fair that has begun — a weekend of one may be over before the fair is — with its weekends
    -- (the user, 2026-11-14: "yes need by week as well"), member_erp_brand_weeks' own: the Monday of the weekend the
    -- fair opens in — named by its Friday, as a fair's week always was — and of every later Monday–Sunday week in which
    -- it is open on a Friday, Saturday or Sunday; a fair that ends on a Monday is one weekend, the standing booth of two
    -- months nine. A year at most. Its days and its Mondays also as text: what a bill's sale day is read against.
    SELECT e.id,coalesce(nullif(btrim(v.display_name),''),e.venue_key) AS venue,
      coalesce(nullif(btrim(org.name),''),nullif(btrim(e.erp_organiser_text),'')) AS organizer,
      e.start_date,e.end_date,e.period_month,w.mondays,array_length(w.mondays,1) AS weekends,w.monday_texts,
      to_char(e.start_date,'YYYY-MM-DD') AS start_text,to_char(e.end_date,'YYYY-MM-DD') AS end_text,
      -- (20270108110000) Whether the last of them is no weekend, but the fair's last days standing alone (below).
      (array_length(w.mondays,1)>1 AND e.end_date<w.mondays[array_length(w.mondays,1)]+4) AS last_days
    FROM comm_venue_events e LEFT JOIN comm_venues v ON v.venue_key=e.venue_key
    LEFT JOIN comm_organisers org ON org.id=e.organiser_id
    CROSS JOIN LATERAL (SELECT date_trunc('week',e.start_date::timestamp) AS first_monday) m
    CROSS JOIN LATERAL (
      SELECT array_agg(s.monday ORDER BY s.monday) AS mondays,
             array_agg(to_char(s.monday,'YYYY-MM-DD') ORDER BY s.monday) AS monday_texts
        FROM (SELECT gs::date AS monday
                FROM generate_series(m.first_monday,
                                     LEAST(GREATEST(date_trunc('week',e.end_date::timestamp),m.first_monday),
                                           m.first_monday+interval '52 weeks'),
                                     interval '7 days') AS gs) s
       WHERE s.monday=m.first_monday::date OR (e.start_date<=s.monday+6 AND e.end_date>=s.monday+4)
          -- (20270108110000) The days left after a fair's last weekend, a Monday to a Thursday, stand with that weekend
          -- while the two are seven days at most: Friday to Monday is one fair. Longer, they are a week of their own.
          OR (p_by_week AND e.end_date-GREATEST(e.start_date,s.monday-7)>=7)) w
    WHERE e.start_date IS NOT NULL AND e.end_date IS NOT NULL AND e.start_date<=v_today
  ), fair_weekends AS (
    -- (20261114110000) A fair's weekends, one row each. A weekend's days run from its week's Monday (the fair's first
    -- day, for its first) to the day before its next weekend's week (the fair's last day, for its last).
    SELECT f.id,f.venue,f.organizer,f.start_date,f.end_date,f.period_month,f.weekends,(g.monday+4) AS week,
      CASE WHEN g.nth=1 THEN f.start_date ELSE g.monday END AS span_start,
      coalesce(f.mondays[g.nth::integer+1]-1,f.end_date) AS span_end
    FROM fairs f CROSS JOIN LATERAL unnest(f.mondays) WITH ORDINALITY AS g(monday,nth)
  ), fair_bills AS (
    -- (20261114110000) Each bill at a fair, in the weekend it was sold in: the fair day the ERP names when that is one
    -- of the fair's days, else its order date; before the fair's second weekend's week a bill is its first weekend's,
    -- from its last weekend's week on its last's. A fair of one weekend holds every bill, as before. `done`: the
    -- weekend is over — its board stands from its last day, as a fair's stood from the fair's last day.
    SELECT o.*,f.id AS fair_id,f.mondays[k.nth]+4 AS week,
      (coalesce(f.mondays[k.nth+1]-1,f.end_date)<=v_today) AS done,
      -- (20270108110000) The weekend whose brand week it is, and whether that one is over: the board's own, but a fair's
      -- last days are the brand week of the weekend before them, over when the fair is — as a claim reads it.
      f.mondays[LEAST(k.nth,f.weekends-f.last_days::integer)]+4 AS brand_week,
      (CASE WHEN f.last_days AND k.nth>=f.weekends-1 THEN f.end_date ELSE coalesce(f.mondays[k.nth+1]-1,f.end_date) END
        <=v_today) AS brand_done
    FROM order_facts o
    JOIN fairs f ON f.id=o.fair_event_id
    -- The sale day, as text — a day that does not read is no day and no error — read only for a fair of several
    -- weekends: a fair of one is its first and its last, and takes every bill whatever it says.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN f.weekends=1 THEN NULL
                  WHEN left(coalesce(o.fair_day,''),10) ~ '^\d{4}-\d{2}-\d{2}$'
                       AND left(o.fair_day,10) BETWEEN f.start_text AND f.end_text THEN left(o.fair_day,10)
                  ELSE to_char(o.order_date,'YYYY-MM-DD') END AS sold OFFSET 0) d
    -- Its weekend: the first, and one more for each later weekend whose Monday is on or before that day.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN f.weekends=1 THEN 1
                  ELSE (SELECT 1+count(*)::integer FROM unnest(f.monday_texts[2:]) AS t(monday) WHERE t.monday<=d.sold)
             END AS nth OFFSET 0) k
  ), erp_weeks AS (
    -- The first layer: the booth the ERP's Sales Attending lists each seller
    -- at — each weekend it is open (20261114060000).
    SELECT w.*,
      -- (20270108110000) Listed at two booths that weekend, and the one they wrote more bills at is a fair whose last
      -- days stand alone: those days' bills were counted in. On the boards the week's own bills choose, below.
      coalesce(w.booths>1 AND f.last_days AND w.week=f.mondays[f.weekends-1]+4,false) AS by_bills
    FROM public.member_erp_brand_weeks(p_sub_department) w LEFT JOIN fairs f ON f.id=w.fair_id
    WHERE w.staff_id IN (SELECT id FROM roster)
  ), written AS (
    -- What each seller wrote each weekend that is over, by the brand each bill
    -- names — its booth pick, else its own brand. Only for guessing the week's brand.
    -- (20270108110000) Read twice from here on: by its board's week, which says where somebody scores (board), and by
    -- its weekend, which says their brand week. The two are one but for a fair's last days standing alone.
    SELECT r.board,r.week,b.staff_id,coalesce(b.booth_pick,b.own_brand) AS brand,
      sum(b.revenue) AS amount,count(*) AS bills
    FROM fair_bills b
    CROSS JOIN LATERAL (VALUES (true,b.week,b.done),(false,b.brand_week,b.brand_done)) AS r(board,week,done)
    WHERE r.done AND b.owner AND coalesce(b.booth_pick,b.own_brand) IS NOT NULL
    GROUP BY r.board,r.week,b.staff_id,coalesce(b.booth_pick,b.own_brand)
  ), guessed AS (
    -- The second layer, only where the ERP lists them at no booth that
    -- weekend — the engine as it was: the brand they opened the most bills
    -- for that week, then the most sales.
    SELECT DISTINCT ON (w.board,w.staff_id,w.week) w.board,w.staff_id,w.week,w.brand,
      -- (20270108110000) On the ERP's list all the same, at two booths: the week's own bills only choose between them.
      (e.staff_id IS NOT NULL) AS listed
    FROM written w
    LEFT JOIN erp_weeks e ON e.staff_id=w.staff_id AND e.week=w.week
    WHERE e.staff_id IS NULL OR (w.board AND e.by_bills)
    ORDER BY w.board,w.staff_id,w.week,w.bills DESC,w.amount DESC,w.brand
  ), week_brand AS (
    SELECT r.board,e.staff_id,e.week,e.brand,'erp'::text AS source FROM erp_weeks e
    CROSS JOIN (VALUES (true),(false)) AS r(board) WHERE NOT (r.board AND e.by_bills)
    UNION ALL
    SELECT g.board,g.staff_id,g.week,g.brand,CASE WHEN g.listed THEN 'erp' ELSE 'auto' END FROM guessed g
  ), owned AS (
    -- (20261114110000) What each seller wrote at each fair each weekend that is over, by the booth it was picked at
    -- (none: NULL) — added up first, so the guessed brands below meet a few rows, not every bill.
    SELECT r.board,b.fair_id,r.week,b.staff_id,b.booth_pick,sum(b.revenue) AS amount,count(*) AS bills
    FROM fair_bills b
    CROSS JOIN LATERAL (VALUES (true,b.week,b.done),(false,b.brand_week,b.brand_done)) AS r(board,week,done)
    WHERE r.done AND b.owner
    GROUP BY r.board,b.fair_id,r.week,b.staff_id,b.booth_pick
  ), fits AS (
    -- At each fair that weekend, what can be a guessed seller's booth's: the
    -- bills picked at that brand's booth, and the bills with no pick.
    SELECT o.board,o.fair_id,o.week,o.staff_id,g.brand,
      sum(o.amount) AS amount,sum(o.bills) AS bills
    FROM owned o
    JOIN guessed g ON g.board=o.board AND g.staff_id=o.staff_id AND g.week=o.week
    WHERE o.booth_pick IS NULL OR o.booth_pick=g.brand
    GROUP BY o.board,o.fair_id,o.week,o.staff_id,g.brand
  ), placed AS (
    -- The ONE booth a week that scores: the one the ERP lists them at; else
    -- their guessed brand, at the fair with the most bills for it.
    SELECT r.board,e.fair_id,e.week,e.staff_id,e.brand,'erp'::text AS source FROM erp_weeks e
    CROSS JOIN (VALUES (true),(false)) AS r(board) WHERE e.fair_id IS NOT NULL AND NOT (r.board AND e.by_bills)
    UNION ALL
    (SELECT DISTINCT ON (x.board,x.staff_id,x.week) x.board,x.fair_id,x.week,x.staff_id,x.brand,'auto'::text
     FROM fits x
     ORDER BY x.board,x.staff_id,x.week,x.bills DESC,x.amount DESC,x.fair_id)
  ), appearances AS (
    -- Every bill of a weekend that is over, at the booth it was written at:
    -- its pick, else the booth its seller worked that weekend, else its own
    -- brand (NULL: the fair's no-brand board).
    SELECT b.id,b.staff_id,b.fair_id,b.week,b.cleared,b.revenue,
      coalesce(b.booth_pick,wb.brand,b.own_brand) AS booth,wb.source
    FROM fair_bills b
    -- (20270108110000) … a fair's last days at the booth of the weekend before them.
    LEFT JOIN week_brand wb ON wb.staff_id=b.staff_id AND wb.week=b.brand_week AND wb.board=(b.brand_week=b.week)
    WHERE b.done
  ), booth_people AS (
    SELECT a.fair_id,a.week,a.booth,a.staff_id,
      max(a.source) AS source,
      -- (20261114110000) The booth of their brand week of THIS weekend.
      EXISTS(SELECT 1 FROM placed pl WHERE pl.board AND pl.staff_id=a.staff_id AND pl.fair_id=a.fair_id AND pl.week=a.week
        AND pl.brand IS NOT DISTINCT FROM a.booth) AS scoring,
      coalesce(sum(a.revenue) FILTER(WHERE a.cleared),0) AS sales,
      coalesce(sum(a.revenue) FILTER(WHERE NOT a.cleared),0) AS held,
      count(*) FILTER(WHERE a.cleared) AS orders
    FROM appearances a
    GROUP BY a.fair_id,a.week,a.booth,a.staff_id
  ), events AS (
    -- A board a booth a weekend: a fair of one weekend as before — its days, its week, its month; a fair of several,
    -- each weekend's own days, its Friday and that Friday's month.
    SELECT fw.id AS fair_id,fw.week,fw.weekends,bp.booth,fw.venue,fw.organizer,fw.span_start,fw.span_end,
      CASE WHEN fw.weekends>1 THEN date_trunc('month',fw.week::timestamp)::date ELSE fw.period_month END AS period_month,
      public.member_arena_week_closes_on(fw.week) AS closes_on,
      jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'sales',bp.sales,'held',bp.held,
        'orders',bp.orders,'source',bp.source,'confirmed',bp.source='erp','scoring',bp.scoring) ORDER BY p.name,p.id) AS people
    FROM booth_people bp JOIN fair_weekends fw ON fw.id=bp.fair_id AND fw.week=bp.week JOIN roster p ON p.id=bp.staff_id
    GROUP BY fw.id,fw.week,fw.weekends,bp.booth,fw.venue,fw.organizer,fw.span_start,fw.span_end,fw.period_month
  ), loose AS (
    SELECT count(DISTINCT o.id) AS orders,coalesce(sum(o.revenue),0) AS sales
    FROM order_facts o WHERE o.fair_event_id IS NULL AND o.cleared
  ), off_week AS (
    -- On a board without scoring: another booth than the seller's brand week,
    -- a second fair that week, or the no-brand board.
    SELECT coalesce(sum(bp.orders),0) AS orders,coalesce(sum(bp.sales),0) AS sales
    FROM booth_people bp WHERE NOT bp.scoring
  ), shown_weeks AS (
    -- Each seller's brand week, this month's weekends and the two months'
    -- before: where the ERP lists them (upcoming weekends too), else where the
    -- second layer placed them by their bills — the fair's days, first to last.
    SELECT e.staff_id,e.week,'erp'::text AS source,e.brand,e.fair_id,e.venue,e.organizer,e.start_date,e.end_date,e.booths
    FROM erp_weeks e WHERE e.week>=v_weeks_from AND e.week<v_weeks_until
    UNION ALL
    SELECT pl.staff_id,pl.week,'auto'::text,pl.brand,pl.fair_id,fw.venue,fw.organizer,fw.start_date,fw.end_date,NULL::integer
    FROM placed pl JOIN fair_weekends fw ON fw.id=pl.fair_id AND fw.week=pl.week
    WHERE NOT pl.board AND pl.source='auto' AND pl.week>=v_weeks_from AND pl.week<v_weeks_until
  )
  SELECT jsonb_build_object(
    'asOf',now(),'provisional',true,
    'events',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',e.fair_id::text||'|'||coalesce(e.booth,'')||CASE WHEN e.weekends>1 THEN '|'||to_char(e.week,'YYYY-MM-DD') ELSE '' END,
      'fairId',e.fair_id,'brand',e.booth,'venue',e.venue,'organizer',e.organizer,'start',e.span_start,'end',e.span_end,
      'week',e.week,'closesOn',e.closes_on,'locked',v_today>e.closes_on,
      'periodMonth',to_char(e.period_month,'YYYY-MM'),'people',e.people)
      ORDER BY e.span_end,e.span_start,e.fair_id,e.booth NULLS LAST) FROM events e),'[]'::jsonb),
    'weeks',coalesce((SELECT jsonb_agg(jsonb_build_object('staffId',w.staff_id,'week',w.week,'source',w.source,
      'brand',w.brand,'fairId',w.fair_id,'venue',w.venue,'organizer',w.organizer,'start',w.start_date,'end',w.end_date,
      'booths',w.booths) ORDER BY w.week,w.staff_id) FROM shown_weeks w),'[]'::jsonb),
    'unassignedOrders',(SELECT orders FROM loose),
    'unassignedSales',(SELECT sales FROM loose),
    'offWeekOrders',(SELECT orders FROM off_week),
    'offWeekSales',(SELECT sales FROM off_week),
    'championship',jsonb_build_object('status','pending',
      'reason','Championship totals need every ranking source and a settled scoring ledger. Fair finishes stand on their own until then.'))
  INTO v_result;
  RETURN v_result;
END $function$;

COMMENT ON FUNCTION public.member_arena_booth_history_for_staff(uuid, uuid, boolean) IS
  'The Arena''s booth boards. p_by_week: a board is one Monday–Sunday week of a fair, seven days at most (2027-01-02) — what the Arena ranks, through the two-argument one. False: a fair''s last days, Monday to Thursday, stay with its last weekend, which is how a brand week is claimed (member_claim_brand_week, member_admin_brand_weeks). `weeks`, the brand weeks, are the same either way.';
REVOKE ALL ON FUNCTION public.member_arena_booth_history_for_staff(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_arena_booth_history_for_staff(uuid, uuid, boolean) TO service_role;

-- What the Arena asks.
CREATE OR REPLACE FUNCTION public.member_arena_booth_history_for_staff(p_sub_department uuid, p_scheme uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.member_arena_booth_history_for_staff(p_sub_department,p_scheme,true);
END $function$;

-- The two that read a claim's booth out of the boards: the fairs unsplit, as they have read them.
DO $$
DECLARE
  v_swap text[];
  v_def  text;
BEGIN
  FOREACH v_swap SLICE 1 IN ARRAY ARRAY[
    ['public.member_claim_brand_week(uuid, uuid, date)',
     'member_arena_booth_history_for_staff(p_sub,v_scheme)', 'member_arena_booth_history_for_staff(p_sub,v_scheme,false)'],
    ['public.member_admin_brand_weeks(uuid, text)',
     'member_arena_booth_history_for_staff(p_sub_department,v_scheme)', 'member_arena_booth_history_for_staff(p_sub_department,v_scheme,false)']]
  LOOP
    v_def := replace(pg_get_functiondef(to_regprocedure(v_swap[1])), E'\r', '');
    CONTINUE WHEN position(v_swap[3] IN v_def) > 0;
    EXECUTE replace(v_def, v_swap[2], v_swap[3]);
  END LOOP;
END $$;

-- What stands now is what was tested.
DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(format('%s is md5 %s', f.proc, md5(replace(p.prosrc, E'\r', ''))), '; ' ORDER BY f.proc) INTO v_bad
    FROM arena_week_board_fns f
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(f.proc)
   WHERE md5(replace(p.prosrc, E'\r', '')) IS DISTINCT FROM f.makes;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Not the body this migration makes: %', v_bad;
  END IF;
END $$;

COMMIT;
