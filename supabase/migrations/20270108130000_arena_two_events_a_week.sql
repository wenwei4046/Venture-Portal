-- ============================================================================
-- 20270108130000_arena_two_events_a_week.sql
-- The days before the weekend at a fair of several weeks are an event of their own (2027-01-02).
-- ============================================================================
--
-- The user, of a solo fair over seven days: it is counted a Monday–Sunday week at a time, its week 1, its week 2 — and
-- "可能第二个星期只做 3 天 … 而 weekend 那边又会做另外一个 fair（就是五六日的话），这样他在那个 week 就有两个 event".
--
-- One booth a week scored, whoever they were. Somebody at 2990s' booth in Penang until the Wednesday and at Mid Valley from
-- the Friday had one of the two with no points: SHELDON TAN's RM 32,088 at Southkey (3–6 Dec), because he had sold in Penang
-- on that Monday. Now both score, when
--   * the ERP's Sales Attending lists them at both booths — a stray bill at a fair they do not work is no event; and
--   * all they sold that week at the fair of several weeks was sold from Monday to Thursday.
-- Two booths on the same weekend are as before: the one with the most bills.
--
-- And two corrections to 20270108110000:
--   * a fair's last days (28–31 Dec) are in the month they stand in, December — not January, their week's Friday's. The app
--     reads it by the days (arenaBoardMonth); periodMonth says the same.
--   * the rule as the user gave it: a fair is split when it is longer than seven days, and only then.
--
-- BRAND WEEKS AND CLAIMS DO NOT MOVE: asked unsplit (p_by_week => false) the function answers what it answered.
--
-- member_arena_booth_history_for_staff(sub, scheme, by_week) is production's body (md5 9661bd0b…, = 20270108110000's) with
-- the changes marked 20270108130000 in it. Its readers do not change; the kept copies are worked out again by themselves.
--
-- Rollback, in words: re-apply 20270108110000's function.
--
-- PGlite: tests/member-sql/validate-arena-a-week-a-board.mjs (production's bodies, both migrations verbatim, twice).

BEGIN;

-- Production's body, or this migration's own once it has run — else nothing is touched.
DO $$
DECLARE
  v_md5 text;
BEGIN
  SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc
   WHERE oid = to_regprocedure('public.member_arena_booth_history_for_staff(uuid, uuid, boolean)');
  IF v_md5 IS DISTINCT FROM '9661bd0b371192c6781a8bd54c350bce' AND v_md5 IS DISTINCT FROM '755777ec220718b63d0e949220e15f29' THEN
    RAISE EXCEPTION 'member_arena_booth_history_for_staff is md5 %, not the body this migration was written from', coalesce(v_md5, '(not there)');
  END IF;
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
      x.fair->>'fairDate' AS fair_day,so.order_date,
      -- (20270108130000) The booth as the ERP numbers it: its Sales Attending names who works there.
      x.fair->>'projectId' AS project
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
       WHERE s.monday=m.first_monday::date
          -- (20270108130000) By week: a fair of more than seven days is every Monday–Sunday week it is open in, the days
          -- after its last weekend too; one of seven or fewer is one fair, whatever weekday it ends on.
          OR CASE WHEN p_by_week THEN e.end_date-e.start_date>=7
                  ELSE e.start_date<=s.monday+6 AND e.end_date>=s.monday+4 END) w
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
        <=v_today) AS brand_done,
      -- (20270108130000) Sold from a Monday to a Thursday at a fair of several weeks.
      (f.weekends>1 AND d.sold<to_char(f.mondays[k.nth]+4,'YYYY-MM-DD')) AS weekday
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
  ), worked AS (
    -- (20270108130000) What each seller wrote each week that is over at each booth the ERP lists them at, and whether all
    -- of it was sold on the days before the weekend of a fair of several weeks.
    SELECT b.staff_id,b.week,b.fair_id,b.booth_pick AS brand,count(*) AS bills,sum(b.revenue) AS amount,bool_and(b.weekday) AS days
    FROM fair_bills b
    WHERE p_by_week AND b.done AND b.owner AND b.booth_pick IS NOT NULL
      AND EXISTS(SELECT 1 FROM erp_booth_staff bs JOIN comm_agent_aliases al ON al.erp_salesperson_id=bs.erp_salesperson_id
        JOIN erp_booths eb ON eb.erp_project_id=bs.erp_project_id
        WHERE al.staff_id=b.staff_id AND bs.erp_project_id::text=b.project AND lower(eb.status) NOT IN ('cancelled','canceled')
          AND eb.start_date<=b.week+2 AND eb.end_date>=b.week-4)
    GROUP BY b.staff_id,b.week,b.fair_id,b.booth_pick
  ), day_events AS (
    -- (20270108130000) TWO EVENTS IN ONE WEEK (the user, 2027-01-02, of a fair of several weeks: "他第二个星期做 3 天，而
    -- weekend 那边又会做另外一个 fair … 这样他在那个 week 就有两个 event"). The days before the weekend there are an event of
    -- their own, and what follows places the weekend without them: with no other fair that weekend, they are the week's one.
    SELECT DISTINCT ON (w.staff_id,w.week) w.staff_id,w.week,w.fair_id,w.brand
    FROM worked w WHERE w.days
    ORDER BY w.staff_id,w.week,w.bills DESC,w.amount DESC,w.fair_id,w.brand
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
      AND NOT (r.board AND EXISTS(SELECT 1 FROM day_events de WHERE de.staff_id=b.staff_id AND de.week=b.week
        AND de.fair_id=b.fair_id AND de.brand=b.booth_pick))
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
      AND NOT (r.board AND EXISTS(SELECT 1 FROM day_events de WHERE de.staff_id=b.staff_id AND de.week=b.week
        AND de.fair_id=b.fair_id AND de.brand=b.booth_pick))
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
  ), scored AS (
    -- (20270108130000) The boards that score: the booth of the weekend; the days before it at another fair; and, where the
    -- ERP's one booth of that weekend is those very days', the other fair it lists them at.
    SELECT pl.staff_id,pl.week,pl.fair_id,pl.brand FROM placed pl WHERE pl.board
    UNION
    SELECT de.staff_id,de.week,de.fair_id,de.brand FROM day_events de
    WHERE NOT EXISTS(SELECT 1 FROM placed pl WHERE pl.board AND pl.staff_id=de.staff_id AND pl.week=de.week AND pl.fair_id=de.fair_id)
    UNION
    (SELECT DISTINCT ON (w.staff_id,w.week) w.staff_id,w.week,w.fair_id,w.brand
     FROM worked w
     JOIN day_events de ON de.staff_id=w.staff_id AND de.week=w.week AND de.fair_id<>w.fair_id
     JOIN placed pl ON pl.board AND pl.staff_id=de.staff_id AND pl.week=de.week AND pl.fair_id=de.fair_id AND pl.brand=de.brand
     WHERE NOT w.days
     ORDER BY w.staff_id,w.week,w.bills DESC,w.amount DESC,w.fair_id,w.brand)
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
      EXISTS(SELECT 1 FROM scored pl WHERE pl.staff_id=a.staff_id AND pl.fair_id=a.fair_id AND pl.week=a.week
        AND pl.brand IS NOT DISTINCT FROM a.booth) AS scoring,
      coalesce(sum(a.revenue) FILTER(WHERE a.cleared),0) AS sales,
      coalesce(sum(a.revenue) FILTER(WHERE NOT a.cleared),0) AS held,
      count(*) FILTER(WHERE a.cleared) AS orders
    FROM appearances a
    GROUP BY a.fair_id,a.week,a.booth,a.staff_id
  ), events AS (
    -- A board a booth a weekend: a fair of one weekend as before — its days, its week, its month; a fair of several,
    -- each weekend's own days, its Friday and that Friday's month.
    -- (20270108130000) Last days have no Friday of theirs: their month is their own first day's (28–31 Dec: December).
    SELECT fw.id AS fair_id,fw.week,fw.weekends,bp.booth,fw.venue,fw.organizer,fw.span_start,fw.span_end,
      CASE WHEN fw.weekends>1 THEN date_trunc('month',(CASE WHEN fw.week>fw.span_end THEN fw.span_start ELSE fw.week END)::timestamp)::date
           ELSE fw.period_month END AS period_month,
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

-- What stands now is what was tested.
DO $$
DECLARE
  v_md5 text;
BEGIN
  SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc
   WHERE oid = to_regprocedure('public.member_arena_booth_history_for_staff(uuid, uuid, boolean)');
  IF v_md5 IS DISTINCT FROM '755777ec220718b63d0e949220e15f29' THEN
    RAISE EXCEPTION 'Not the body this migration makes: member_arena_booth_history_for_staff is md5 %', v_md5;
  END IF;
END $$;

COMMIT;
