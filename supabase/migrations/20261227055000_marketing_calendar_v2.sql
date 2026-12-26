-- 20261227055000_marketing_calendar_v2.sql
-- 2026-12-27 — Marketing View v2, the Calendar (docs/design_handoff_marketing_view_v2/notes/11): what falls on a day beside
-- the tasks' own stages, which mkt_board() says, and the campaigns, which mkt_campaign_list() says.
--
--   mkt_calendar(from, to)   Marketing · View, at most 400 days
--     minutes    every minutes with a Date field filled in on one of these days (a shoot, the next meeting): which fields,
--                and whose days they are — everybody its People fields name, and whoever wrote it. Said as mkt_minutes_list()
--                says a minutes, but without its words.
--     keyDates   the companies' key dates that may fall in it; one that comes back every year, from its own day on
--     holidays   HR's public holidays for Selangor in these days (the board's own go back one month only)
--
-- A reader alone: no table, no grant and no live function changes. The app that runs meanwhile never calls it.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-calendar-v2.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION public.mkt_calendar(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  c_uuid CONSTANT text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  c_day  CONSTANT text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 400 THEN
    RAISE EXCEPTION 'Pick a range of at most 400 days.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'minutes', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'made', (m.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
               'project', p.id, 'trackId', p.track_id, 'projectTitle', p.title, 'projectStatus', p.status, 'sub', p.subsidiary_id,
               'dates', d.dates,
               'people', coalesce((
                 SELECT jsonb_agg(DISTINCT w.who) FROM (
                   SELECT x.who FROM jsonb_array_elements(v.fields) f(v)
                    CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name')) = 'array' THEN m.vals -> (f.v ->> 'name') ELSE '[]'::jsonb END) x(who)
                    WHERE f.v ->> 'type' = 'People' AND x.who ~* c_uuid
                   UNION ALL
                   SELECT s.id::text FROM public.hr_staff_costs s WHERE s.user_id = m.created_by AND s.status = 'active') w), '[]'::jsonb))
               ORDER BY m.created_at, m.id)
        FROM public.mkt_minutes m
        LEFT JOIN public.mkt_projects p ON p.id = m.project_id
        JOIN public.mkt_minutes_versions v ON v.template_id = m.template_id AND v.version = m.template_version
       CROSS JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object('name', f.v ->> 'name', 'day', m.vals ->> (f.v ->> 'name')) ORDER BY f.n) AS dates
           FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
          WHERE f.v ->> 'type' = 'Date' AND m.vals ->> (f.v ->> 'name') ~ c_day
            AND m.vals ->> (f.v ->> 'name') BETWEEN p_from::text AND p_to::text) d
       WHERE p.deleted_at IS NULL AND d.dates IS NOT NULL), '[]'::jsonb),
    'keyDates', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', k.id, 'sub', k.sub_id, 'day', k.day, 'name', k.name, 'short', k.short, 'yearly', k.yearly) ORDER BY k.day, k.name, k.id)
        FROM public.mkt_key_dates k JOIN public.mkt_subsidiaries s ON s.id = k.sub_id AND s.active
       WHERE k.day <= p_to AND (k.yearly OR k.day >= p_from)), '[]'::jsonb),
    'holidays', coalesce((
      SELECT jsonb_agg(jsonb_build_object('day', h.day, 'name', h.name) ORDER BY h.day, h.name)
        FROM (SELECT DISTINCT x.day, x.name FROM public.att_holidays x
               WHERE x.deleted_at IS NULL AND x.day BETWEEN p_from AND p_to AND public.mkt_holiday_ok(x.states)) h), '[]'::jsonb));
END
$fn$;

COMMENT ON FUNCTION public.mkt_calendar(date, date) IS 'What Marketing''s calendar shows beside tasks and campaigns, in at most 400 days: the dates its minutes set (a shoot, the next meeting) with whose they are, the companies'' key dates, public holidays.';

REVOKE ALL ON FUNCTION public.mkt_calendar(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_calendar(date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
