-- Marketing — Meeting Minutes: every minutes written, in one list (2026-12-20; the user: "没有地方去 Track Back Meeting
-- Minutes"). Read only: nothing here is written.
--
--   Read          mkt_minutes_list() — Marketing · View (a task's page shows its minutes to the same people): each minutes'
--                 meeting day, title, project, attendees, where they stand, and their words for the search. One of a
--                 project deleted (2026-11-17) is left out; a recurring task's are its series'.
--   The page      /marketing/meeting-minutes, on the Projects tab (mkt.projects).
--
-- PGlite: tests/member-sql/validate-marketing-minutes-list.mjs.

CREATE OR REPLACE FUNCTION public.mkt_minutes_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- A staff id among the answers: never shown or searched as it is, only as its person's name.
  c_uuid CONSTANT text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_rows   jsonb;
  v_people jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'title', m.title, 'status', m.status, 'made', (m.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
           'project', p.id, 'trackId', p.track_id, 'kind', p.kind, 'projectTitle', p.title, 'projectStatus', p.status, 'sub', p.subsidiary_id,
           -- The meeting's day: the Date field that says so, else the first; as written, read by the page.
           'day', (SELECT m.vals ->> (f.v ->> 'name') FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                    WHERE f.v ->> 'type' = 'Date' AND coalesce(m.vals ->> (f.v ->> 'name'), '') <> ''
                    ORDER BY (f.v ->> 'name') ~* 'meeting' DESC, f.n LIMIT 1),
           -- Who attended: the template's own (locked) People field, else its first.
           'attendees', (SELECT CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name')) = 'array' THEN m.vals -> (f.v ->> 'name') ELSE '[]'::jsonb END
                           FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                          WHERE f.v ->> 'type' = 'People'
                          ORDER BY coalesce(f.v -> 'lock' = 'true'::jsonb, false) DESC, f.n LIMIT 1),
           'who', w.who,
           'text', left(concat_ws(' ', w.words, nullif(m.notes, '')), 8000))
           ORDER BY m.created_at DESC, m.id), '[]'::jsonb)
    INTO v_rows
    FROM public.mkt_minutes m
    JOIN public.mkt_projects p ON p.id = m.project_id AND p.deleted_at IS NULL
    JOIN public.mkt_minutes_versions v ON v.template_id = m.template_id AND v.version = m.template_version
    CROSS JOIN LATERAL (
      SELECT string_agg(x.t, ' ') FILTER (WHERE x.t !~* c_uuid) AS words,
             coalesce(jsonb_agg(DISTINCT x.t) FILTER (WHERE x.t ~* c_uuid), '[]'::jsonb) AS who
        FROM (SELECT j #>> '{}' AS t FROM jsonb_path_query(m.vals, 'strict $.** ? (@.type() == "string" || @.type() == "number")') j) x
       WHERE btrim(x.t) <> '') w;

  -- The names once, however many minutes name a person.
  SELECT coalesce(jsonb_object_agg(s.id, coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1))), '{}'::jsonb)
    INTO v_people
    FROM public.hr_staff_costs s
   WHERE s.id IN (SELECT e.x::uuid FROM jsonb_array_elements(v_rows) r, jsonb_array_elements_text(r -> 'who') e(x));

  RETURN jsonb_build_object('rows', v_rows, 'people', v_people,
    'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.name)
                        FROM public.mkt_subsidiaries s
                       WHERE s.id::text IN (SELECT r ->> 'sub' FROM jsonb_array_elements(v_rows) r)), '[]'::jsonb));
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_minutes_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_minutes_list() TO authenticated;

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/meeting-minutes', 'mkt.projects')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
