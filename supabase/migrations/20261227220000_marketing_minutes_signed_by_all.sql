-- 20261227220000_marketing_minutes_signed_by_all.sql
-- 2026-12-27 — Marketing View v3, Minutes: everybody who was there may sign them, no PIC on them, and what is changed after they are
-- done is written down.
--
-- Loo, 27 Dec 2026, of who signs: "到场的人都可以签。" Of the PIC who approves minutes: "我觉得这个 PIC 的 setting 先撇除掉", "可以删除掉". Of
-- finished minutes that are changed: "confirm 到完的时候，就要记录曾经谁改过。before confirm 之前改的不用记录 … 没有必要再套多一次签名，但是 at least
-- 知道是谁改的，然后几时改。"
--
--   mkt_minutes.signed  { by: { name, staff, at }, also: [the same, one a person, as they signed], told: [who heard that they can sign] }
--   mkt_minutes_edits   what was changed after they were done: one row a part of them a person changed at one sitting, what stood there and
--                       what stands there since. Put back as it was, no row. A sitting is over once ten minutes pass without a change of
--                       theirs, an hour after it began, and as soon as anybody signs: what somebody signed can always be read there
--
--   mkt_minutes_finish(id, rev, _)    Done: whoever presses it signs, they are completed, and whoever else was there hears once that they
--                                     can sign. (p_pic: the app before this one still sends it; it says nothing any more.)
--   mkt_minutes_sign_own(id, rev)     one press of whoever was there, for themselves alone, on the minutes as they read them
--   mkt_minutes_changed(id)           what was changed since Done, by whom and when; mkt_minutes_whole says the last one (`edited`)
--   mkt_minutes_write(…)              finished ones stay finished and signed: what is changed on them is kept in mkt_minutes_edits, and what has
--                                     to be filled in is not emptied any more
--
-- Gone, with the PIC's link of minutes (a task's own, /t/<code>, stays as it is): mkt_pic_minutes, mkt_pic_minutes_answer,
-- mkt_pic_minutes_file, mkt_minutes_unsend, mkt_minutes_tell, mkt_minutes_pic, mkt_minutes_other_pic; mkt_minutes.link_code, sent_at,
-- pic_name, pic_wa, pic_reply. Production had sent none (read 2026-12-27: one minutes, deleted, with nothing in any of them).
--
-- From PRODUCTION's bodies (read 2026-12-27, md5(prosrc)), its own statements swapped (pg_temp.swap_check — whitespace-blind, exactly once):
--   mkt_minutes_write      19f2c0c3   mkt_minutes_whole      ed302216   mkt_minutes_list       019da32c
--   mkt_pic_stage_file     97b133ea   mkt_pic_may_read       137cd4df   (both: as they were before 20261227060000)
-- Made again whole, half of it having been the PIC's: mkt_minutes_finish (c7340aa2).
-- Apply after 20261227060000 and 20261227200200 (mkt_has_left: whoever has left hears nothing); 20261227060000 not again after it. Safe to run twice. PGlite: tests/member-sql/validate-marketing-minutes-signed.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── What was changed after they were done ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_minutes_edits (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  minutes_id uuid NOT NULL REFERENCES public.mkt_minutes(id) ON DELETE CASCADE,
  sitting    uuid NOT NULL,
  part       text NOT NULL CHECK (length(part) BETWEEN 1 AND 80),
  was        jsonb,
  became     jsonb,
  user_id    uuid REFERENCES public.users(id),
  staff_id   uuid REFERENCES public.hr_staff_costs(id) ON DELETE SET NULL,
  name       text NOT NULL,
  began_at   timestamptz NOT NULL DEFAULT now(),
  last_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_minutes_edits_minutes ON public.mkt_minutes_edits (minutes_id, id);
COMMENT ON TABLE public.mkt_minutes_edits IS 'What was changed on meeting minutes after they were done (2026-12-27): a row for each part a person changed at one sitting.';
COMMENT ON COLUMN public.mkt_minutes_edits.sitting IS 'Theirs, until ten minutes pass without a change of theirs on these minutes, an hour is over, or somebody signs them.';
COMMENT ON COLUMN public.mkt_minutes_edits.part IS 'title, on, writer, people, or v:<a section''s name>, as in mkt_minutes.touched.';
COMMENT ON COLUMN public.mkt_minutes_edits.was IS 'What stood there before, as mkt_minutes keeps it; none: nothing.';
COMMENT ON COLUMN public.mkt_minutes_edits.name IS 'What whoever changed it was called then.';
ALTER TABLE public.mkt_minutes_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_minutes_edits FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_minutes_edits', 'Marketing minutes changed after they were done', 'Marketing', '{}', 'none',
  p_reason => 'It is itself the record of what was changed; the minutes'' page shows it.');

-- What stands in one part of them, by its key.
CREATE OR REPLACE FUNCTION public.mkt_minutes_part(p_m public.mkt_minutes, p_part text)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN CASE p_part WHEN 'title' THEN to_jsonb(p_m.title) WHEN 'on' THEN to_jsonb(p_m.held_on) WHEN 'writer' THEN to_jsonb(p_m.written_by)
                     WHEN 'people' THEN p_m.people ELSE p_m.vals -> substr(p_part, 3) END;
END
$fn$;

-- …as far as it is read: a blank more, a line nothing is written on, the lines' own keys, the order people were picked in or files were
-- added in are no change. Nothing there: NULL.
CREATE OR REPLACE FUNCTION public.mkt_minutes_plain(p_v jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  CASE jsonb_typeof(p_v)
    WHEN 'string' THEN
      RETURN to_jsonb(nullif(btrim(regexp_replace(p_v #>> '{}', '\s+', ' ', 'g')), ''));
    WHEN 'array' THEN
      RETURN (SELECT jsonb_agg(DISTINCT coalesce(x ->> 'path', x #>> '{}')) FROM jsonb_array_elements(p_v) x);
    WHEN 'object' THEN
      IF jsonb_typeof(p_v -> 'rows') = 'array' THEN
        RETURN (SELECT jsonb_agg(l.cells ORDER BY l.n)
                  FROM (SELECT r.n, (SELECT jsonb_agg(btrim(regexp_replace(c.v, '\s+', ' ', 'g')) ORDER BY c.i) FROM jsonb_array_elements_text(r.v) WITH ORDINALITY c(v, i)) AS cells
                          FROM jsonb_array_elements(p_v -> 'rows') WITH ORDINALITY r(v, n)) l
                 WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.cells) c WHERE c <> ''));
      END IF;
      RETURN p_v;
    ELSE
      RETURN nullif(p_v, 'null'::jsonb);
  END CASE;
END
$fn$;

-- A value as the page counts it: words that are nothing but white space, of whatever kind (a line break, a full-width blank, one that does
-- not break — what JavaScript's trim() takes away), are none.
CREATE OR REPLACE FUNCTION public.mkt_minutes_bare(p_v jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  CASE jsonb_typeof(p_v)
    WHEN 'string' THEN
      RETURN CASE WHEN translate(p_v #>> '{}', E' \t\n\x0b\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff', '') = ''
                  THEN '""'::jsonb ELSE p_v END;
    WHEN 'array' THEN
      RETURN coalesce((SELECT jsonb_agg(public.mkt_minutes_bare(x) ORDER BY n) FROM jsonb_array_elements(p_v) WITH ORDINALITY a(x, n)), p_v);
    WHEN 'object' THEN
      RETURN coalesce((SELECT jsonb_object_agg(k, public.mkt_minutes_bare(x)) FROM jsonb_each(p_v) o(k, x)), p_v);
    ELSE
      RETURN p_v;
  END CASE;
END
$fn$;

-- What has to be filled in and is not, by its name: Done waits for it, and finished minutes keep it. Who was there and the day stand on the
-- page's top.
CREATE OR REPLACE FUNCTION public.mkt_minutes_gaps(p_m public.mkt_minutes)
RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_fields jsonb := (SELECT v.fields FROM public.mkt_minutes_versions v WHERE v.template_id = p_m.template_id AND v.version = p_m.template_version);
BEGIN
  RETURN public.mkt_minutes_missing(v_fields, public.mkt_minutes_bare(p_m.vals)
    || (SELECT coalesce(jsonb_object_agg(f ->> 'name', CASE f ->> 'type' WHEN 'People' THEN p_m.people ELSE to_jsonb(p_m.held_on::text) END), '{}'::jsonb)
          FROM jsonb_array_elements(v_fields) f WHERE public.mkt_minutes_on_top(f) AND f ->> 'type' IN ('People', 'Date')));
END
$fn$;

-- What whoever is signed in just changed on finished minutes, kept beside what it was: more of the same sitting on the same part is one
-- change, from what stood there first; put back as it was, there was none. By the clock as it is now that the minutes are held: whoever
-- signed them meanwhile did so before.
CREATE OR REPLACE FUNCTION public.mkt_minutes_note(p_was public.mkt_minutes, p_now public.mkt_minutes, p_parts text[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_now     timestamptz := clock_timestamp();
  v_signed  timestamptz := (SELECT max((s ->> 'at')::timestamptz)
                              FROM jsonb_array_elements(coalesce(p_now.signed -> 'also', '[]'::jsonb) || coalesce(p_now.signed -> 'by', '[]'::jsonb)) s);
  v_sitting uuid;
  v_part    text;
  v_new     jsonb;
  v_last    public.mkt_minutes_edits;
BEGIN
  v_sitting := coalesce((SELECT e.sitting FROM public.mkt_minutes_edits e WHERE e.minutes_id = p_now.id AND e.user_id = auth.uid()
                          GROUP BY e.sitting
                         HAVING max(e.last_at) > greatest(v_now - interval '10 minutes', v_signed) AND min(e.began_at) > v_now - interval '1 hour'
                          ORDER BY max(e.last_at) DESC LIMIT 1), gen_random_uuid());
  FOREACH v_part IN ARRAY p_parts LOOP
    v_new := public.mkt_minutes_part(p_now, v_part);
    SELECT * INTO v_last FROM public.mkt_minutes_edits e WHERE e.minutes_id = p_now.id AND e.part = v_part ORDER BY e.id DESC LIMIT 1;
    IF v_last.sitting = v_sitting THEN
      IF public.mkt_minutes_plain(v_new) IS NOT DISTINCT FROM public.mkt_minutes_plain(v_last.was) THEN
        DELETE FROM public.mkt_minutes_edits WHERE id = v_last.id;
      ELSE
        UPDATE public.mkt_minutes_edits SET became = v_new, last_at = v_now WHERE id = v_last.id;
      END IF;
    ELSIF public.mkt_minutes_plain(v_new) IS DISTINCT FROM public.mkt_minutes_plain(public.mkt_minutes_part(p_was, v_part)) THEN
      INSERT INTO public.mkt_minutes_edits (minutes_id, sitting, part, was, became, user_id, staff_id, name, began_at, last_at)
      VALUES (p_now.id, v_sitting, v_part, public.mkt_minutes_part(p_was, v_part), v_new, auth.uid(), public.mkt_me_staff(), public.mkt_actor(), v_now, v_now);
    END IF;
  END LOOP;
END
$fn$;

-- ── Who was there, and signs ────────────────────────────────────────────────────────────────────────────────────────

-- Is that person's signature under them?
CREATE OR REPLACE FUNCTION public.mkt_minutes_has_signed(p_signed jsonb, p_staff text)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(p_signed #>> '{by,staff}' = p_staff, false) OR coalesce(p_signed -> 'also' @> jsonb_build_array(jsonb_build_object('staff', p_staff)), false);
END
$fn$;

-- Whoever was there and has a login that opens Marketing hears that they can sign, once: when the minutes are done, or when they are put
-- under People after — p_before: who stood there until then; they were not added by anybody.
CREATE OR REPLACE FUNCTION public.mkt_minutes_invite(p_minutes uuid, p_title text, p_before jsonb DEFAULT '[]'::jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m  public.mkt_minutes;
  v_to uuid[];
BEGIN
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_minutes FOR UPDATE;
  v_to := ARRAY(SELECT s.id
                  FROM jsonb_array_elements_text(v_m.people) WITH ORDINALITY x(id, n)
                  JOIN public.hr_staff_costs s ON s.id::text = x.id AND NOT public.mkt_has_left(s.id)
                  JOIN public.users u ON u.id = s.user_id AND u.is_active AND u.id IS DISTINCT FROM auth.uid()
                  LEFT JOIN public.titles k ON k.id = s.title_id
                 WHERE NOT coalesce(p_before ? x.id, false) AND NOT coalesce(v_m.signed -> 'told' ? x.id, false) AND NOT public.mkt_minutes_has_signed(v_m.signed, x.id)
                   -- As its comments have it (mkt_talk_say): Marketing's people; somebody else by a cell of their own, or their title's.
                   AND (s.id IN (SELECT r.staff_id FROM public.mkt_roster() r)
                        OR coalesce((SELECT c.scope IS NOT NULL FROM public.user_permission_cells c WHERE c.user_id = u.id AND c.function_key = 'marketing' AND c.action = 'view' LIMIT 1),
                                    EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = k.template_id AND g.function_key = 'marketing' AND g.action = 'view')))
                 ORDER BY x.n);
  IF cardinality(v_to) = 0 THEN
    RETURN;
  END IF;
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT s.user_id, 'marketing', left(p_title, 200), left(coalesce(nullif(btrim(v_m.title), ''), 'Minutes') || ' · you can sign them', 400), 'mkt_project', v_m.code,
         jsonb_build_object('type', 'minutes_sign', 'track', v_m.code, 'on', 'minutes')
    FROM public.hr_staff_costs s WHERE s.id = ANY (v_to);
  UPDATE public.mkt_minutes SET signed = signed || jsonb_build_object('told', coalesce(signed -> 'told', '[]'::jsonb) || to_jsonb(v_to)) WHERE id = v_m.id;
END
$fn$;

-- Done: what has to be filled in is, and whoever presses it signs. Done already, they stay as they are, signed by whoever was first.
CREATE OR REPLACE FUNCTION public.mkt_minutes_finish(p_id uuid, p_rev integer, p_pic jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m       public.mkt_minutes;
  v_missing text[];
  v_l       uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Writing minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.intake THEN
    RAISE EXCEPTION 'These minutes are written on the page of their task.' USING ERRCODE = '22023';
  END IF;
  IF v_m.status = 'draft' THEN
    IF p_rev IS DISTINCT FROM v_m.rev THEN
      RAISE EXCEPTION '% changed these minutes since you opened them.', coalesce((SELECT u.name FROM public.users u WHERE u.id = v_m.updated_by), 'Somebody') USING ERRCODE = 'PT409';
    END IF;
    v_missing := public.mkt_minutes_gaps(v_m);
    IF cardinality(v_missing) > 0 THEN
      RAISE EXCEPTION 'Still to fill in: %.', array_to_string(v_missing, ', ') USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_minutes
       SET title = coalesce(nullif(btrim(public.mkt_minutes_bare(to_jsonb(title)) #>> '{}'), ''), (SELECT v.name FROM public.mkt_minutes_versions v WHERE v.template_id = v_m.template_id AND v.version = v_m.template_version), 'Minutes'),
           rev = rev + 1, updated_by = auth.uid(), updated_at = now(),
           signed = jsonb_build_object('by', jsonb_strip_nulls(jsonb_build_object('name', public.mkt_actor(), 'staff', public.mkt_me_staff(), 'at', clock_timestamp()))),
           status = 'completed', completed_at = now(), completed_by = public.mkt_actor()
     WHERE id = v_m.id;
    PERFORM public.mkt_minutes_invite(v_m.id, public.mkt_actor() || ' finished the minutes');
    SELECT * INTO v_m FROM public.mkt_minutes WHERE id = v_m.id;
    FOR v_l IN SELECT l.project_id FROM public.mkt_minutes_links l WHERE l.minutes_id = v_m.id ORDER BY l.seq LOOP
      PERFORM public.mkt_log(v_l, 'minutes done', p_data => jsonb_build_object('minutes', v_m.id, 'code', v_m.code, 'title', v_m.title));
    END LOOP;
  END IF;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status, 'signed', v_m.signed - 'told');
END
$fn$;

-- Signed by whoever is signed in, for themselves: they were there, the minutes are done, and they stand as they were read. Pressed again,
-- it is the signature that is there.
CREATE OR REPLACE FUNCTION public.mkt_minutes_sign_own(p_id uuid, p_rev integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
  v_m  public.mkt_minutes;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.intake THEN
    RAISE EXCEPTION 'These minutes are signed on the page of their task.' USING ERRCODE = '22023';
  END IF;
  IF v_m.status = 'draft' THEN
    RAISE EXCEPTION 'They can be signed once they are done.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.mkt_minutes_has_signed(v_m.signed, v_me::text) THEN
    IF NOT coalesce(v_m.people ? v_me::text, false) THEN
      RAISE EXCEPTION 'Only whoever was there signs.' USING ERRCODE = '42501';
    END IF;
    IF p_rev IS DISTINCT FROM v_m.rev THEN
      RAISE EXCEPTION '% changed these minutes since you opened them.', coalesce((SELECT u.name FROM public.users u WHERE u.id = v_m.updated_by), 'Somebody') USING ERRCODE = 'PT409';
    END IF;
    UPDATE public.mkt_minutes
       SET signed = signed || jsonb_build_object('also', coalesce(signed -> 'also', '[]'::jsonb) || jsonb_build_object('name', public.mkt_actor(), 'staff', v_me, 'at', clock_timestamp()))
     WHERE id = v_m.id
    RETURNING * INTO v_m;
  END IF;
  -- What told them they can is read.
  UPDATE public.app_notifications n SET read_at = now()
   WHERE n.user_id = auth.uid() AND n.kind = 'marketing' AND n.read_at IS NULL AND n.ref_id = v_m.code AND n.data ->> 'type' = 'minutes_sign';
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status, 'signed', v_m.signed - 'told');
END
$fn$;

-- ── Written ─────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$v_me     uuid := public.mkt_me_staff();$q$,
$q$v_me     uuid := public.mkt_me_staff();
  v_old    public.mkt_minutes;$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$ARRAY['title', 'on', 'writer', 'people', 'pic']$q$, $q$ARRAY['title', 'on', 'writer', 'people']$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$OR (p_rev IS NULL AND v_m.created_by IS DISTINCT FROM auth.uid())
     OR (v_m.status <> 'draft' AND coalesce(v_patch ->> 'open', '') <> 'true') THEN$q$,
$q$OR (p_rev IS NULL AND v_m.created_by IS DISTINCT FROM auth.uid()) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$IF v_patch ? 'pic' THEN
    v_pic := public.mkt_minutes_pic(v_patch -> 'pic');
    v_other := public.mkt_minutes_other_pic(v_m, v_pic);
  END IF;

  v_vals := v_m.vals;$q$,
$q$v_old := v_m;
  v_vals := v_m.vals;$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$THEN v_people ELSE people END,
         pic_name = coalesce(v_pic ->> 'name', pic_name), pic_wa = coalesce(v_pic ->> 'wa', pic_wa),
         link_code = CASE WHEN NOT v_other THEN link_code END, sent_at = CASE WHEN NOT v_other THEN sent_at END,
         vals = v_vals,$q$,
$q$THEN v_people ELSE people END,
         vals = v_vals,$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$-- Changed after they were finished: signed, and approved, again.
         status = 'draft', completed_at = NULL, completed_by = NULL, signed = CASE WHEN status = 'draft' THEN signed ELSE '{}'::jsonb END,
         pic_reply = CASE WHEN status = 'draft' AND NOT v_other THEN pic_reply END, updated_by = auth.uid(), updated_at = now()
   WHERE id = v_m.id
  RETURNING * INTO v_m;$q$,
$q$updated_by = auth.uid(), updated_at = now()
   WHERE id = v_m.id
  RETURNING * INTO v_m;
  -- Done, they stay done and signed (2026-12-27): what has to be filled in stays filled in, what was changed on them is written down, and
  -- whoever is said to have been there only now hears that they can sign.
  IF v_m.status <> 'draft' THEN
    v_by := concat_ws(', ', CASE WHEN public.mkt_minutes_bare(to_jsonb(v_m.title)) = '""' AND public.mkt_minutes_bare(to_jsonb(v_old.title)) <> '""' THEN 'Title' END,
                      (SELECT string_agg(g, ', ') FROM unnest(public.mkt_minutes_gaps(v_m)) g WHERE g <> ALL (public.mkt_minutes_gaps(v_old))));
    IF v_by <> '' THEN
      RAISE EXCEPTION 'The minutes are done: % cannot be left empty.', v_by USING ERRCODE = '22023';
    END IF;
    PERFORM public.mkt_minutes_note(v_old, v_m, v_keys);
    IF v_patch ? 'people' THEN
      PERFORM public.mkt_minutes_invite(v_m.id, public.mkt_actor() || ' added you to the minutes', v_old.people);
    END IF;
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)',
$q$v_old    public.mkt_minutes;
  v_pic    jsonb;
  v_other  boolean := false;
BEGIN$q$,
$q$v_old    public.mkt_minutes;
BEGIN$q$);

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_minutes_whole(text)',
$q$v_mine := public.mkt_campaign_mine(v_m.created_by);
  v_may := coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false);
  RETURN ($q$,
$q$v_mine := public.mkt_campaign_mine(v_m.created_by);
  RETURN ($q$);
SELECT pg_temp.swap_check('public.mkt_minutes_whole(text)',
$q$v_mine boolean;
  v_may  boolean;
BEGIN$q$,
$q$v_mine boolean;
BEGIN$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_whole(text)',
$q$'signed', CASE WHEN v_m.intake THEN '{}'::jsonb ELSE v_m.signed END,$q$,
$q$'signed', CASE WHEN v_m.intake THEN '{}'::jsonb ELSE v_m.signed - 'told' END,
      -- Whoever reads them, by their People record; whoever was there and has no login to sign with; who changed them last since they were done.
      'me', public.mkt_me_staff(),
      'noLogin', (SELECT coalesce(jsonb_agg(x.id ORDER BY x.n), '[]'::jsonb) FROM jsonb_array_elements_text(v_m.people) WITH ORDINALITY x(id, n)
                   WHERE NOT EXISTS (SELECT 1 FROM public.hr_staff_costs s JOIN public.users u ON u.id = s.user_id AND u.is_active WHERE s.id::text = x.id)),
      'edited', (SELECT jsonb_build_object('by', e.name, 'staff', e.staff_id, 'at', e.last_at) FROM public.mkt_minutes_edits e WHERE e.minutes_id = v_m.id ORDER BY e.last_at DESC, e.id DESC LIMIT 1),$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_whole(text)',
$q$'rules', v.rules),
      'pic', jsonb_build_object('name', v_m.pic_name, 'wa', v_m.pic_wa, 'sentAt', v_m.sent_at, 'reply', v_m.pic_reply,
                                -- Named so that the AI connector takes it out (lib/mcp/hide.ts).
                                'linkCode', CASE WHEN v_may AND v_m.status <> 'draft' THEN v_m.link_code END),
      -- Whom the PIC would be: a linked task's own, else its company's, else a linked campaign's company's.
      'picFor', (SELECT jsonb_build_object('name', x.n, 'wa', x.w)
                   FROM (SELECT p.pic_name AS n, p.pic_whatsapp AS w, 1 AS r, k.seq FROM public.mkt_minutes_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL
                          WHERE k.minutes_id = v_m.id
                         UNION ALL
                         SELECT s.pic_name, s.pic_whatsapp, 2, k.seq FROM public.mkt_minutes_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL
                                                                       JOIN public.mkt_subsidiaries s ON s.id = p.subsidiary_id
                          WHERE k.minutes_id = v_m.id
                         UNION ALL
                         SELECT s.pic_name, s.pic_whatsapp, 3, k.seq FROM public.mkt_campaign_links k JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL
                                                                       JOIN public.mkt_subsidiaries s ON s.id = c.subsidiary_id
                          WHERE k.minutes_id = v_m.id) x
                  WHERE nullif(btrim(x.n), '') IS NOT NULL ORDER BY x.r, x.seq LIMIT 1),
      'links', coalesce($q$,
$q$'rules', v.rules),
      'links', coalesce($q$);

SELECT pg_temp.swap_check('public.mkt_minutes_list()',
$q$'[]'::jsonb),
           'reply', m.pic_reply ->> 'decision',
           'decided',$q$,
$q$'[]'::jsonb),
           'decided',$q$);

-- What was changed since they were done, the newest 200 changes, as each part was kept; and what everybody named in them is called, and is
-- called in full: there may be two of a name.
CREATE OR REPLACE FUNCTION public.mkt_minutes_changed(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_rows jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'sitting', e.sitting, 'part', e.part, 'was', e.was, 'now', e.became, 'by', e.name, 'staff', e.staff_id, 'at', e.last_at) ORDER BY e.id), '[]'::jsonb)
    INTO v_rows
    FROM (SELECT x.* FROM public.mkt_minutes_edits x JOIN public.mkt_minutes m ON m.id = x.minutes_id AND m.deleted_at IS NULL
           WHERE x.minutes_id = p_id ORDER BY x.id DESC LIMIT 200) e;
  RETURN (SELECT jsonb_build_object('rows', v_rows, 'names', coalesce(jsonb_object_agg(s.id, public.mkt_staff_name(s.id)), '{}'::jsonb), 'full', coalesce(jsonb_object_agg(s.id, s.employee_name), '{}'::jsonb))
            FROM public.hr_staff_costs s WHERE s.id::text IN (SELECT j #>> '{}' FROM jsonb_path_query(v_rows, 'strict $.** ? (@.type() == "string")') j));
END
$fn$;

COMMENT ON FUNCTION public.mkt_minutes_whole(text) IS 'One meeting minutes by its ID (MIN-2612-005) or database id: its sections as written, the tasks and campaigns it is linked to, who signed it, who changed it last after it was done.';
COMMENT ON FUNCTION public.mkt_minutes_changed(uuid) IS 'What was changed on one meeting minutes after it was done: each part, what it said before and what it says since, by whom and when.';

-- ── The PIC of minutes ──────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_pic_stage_file(text, text)',
$q$IF NOT FOUND THEN
    RETURN public.mkt_pic_minutes_file(v_code, p_key);  -- minutes have a link of their own (2026-12-27)
  END IF;$q$,
$q$IF NOT FOUND THEN
    RETURN NULL;
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_pic_may_read(text)',
$q$BEGIN
  IF p_name ~ '^(minutes|library)/[0-9a-f-]{36}/[^/]+$' THEN
    RETURN coalesce((public.mkt_pic_stage_file(v_code, split_part(p_name, '/', 2)) ->> 'path') = p_name, false);
  END IF;
  IF coalesce(p_name, '') !~$q$,
$q$BEGIN
  IF coalesce(p_name, '') !~$q$);

DROP FUNCTION IF EXISTS public.mkt_pic_minutes(text);
DROP FUNCTION IF EXISTS public.mkt_pic_minutes_answer(text, text, text, text, timestamptz);
DROP FUNCTION IF EXISTS public.mkt_pic_minutes_file(text, text);
DROP FUNCTION IF EXISTS public.mkt_minutes_unsend(uuid);
DROP FUNCTION IF EXISTS public.mkt_minutes_tell(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.mkt_minutes_pic(jsonb);
DROP FUNCTION IF EXISTS public.mkt_minutes_other_pic(public.mkt_minutes, jsonb);

-- What waited for a PIC is done: whoever wrote them had signed. (A project's own, on its page, is asked there as before.)
UPDATE public.mkt_minutes
   SET status = 'completed', completed_at = coalesce(completed_at, (signed #>> '{by,at}')::timestamptz, updated_at), completed_by = coalesce(completed_by, signed #>> '{by,name}')
 WHERE NOT intake AND status = 'sent';
UPDATE public.mkt_minutes SET signed = signed - 'pic' WHERE NOT intake AND signed ? 'pic';
ALTER TABLE public.mkt_minutes DROP COLUMN IF EXISTS link_code, DROP COLUMN IF EXISTS sent_at, DROP COLUMN IF EXISTS pic_name, DROP COLUMN IF EXISTS pic_wa,
  DROP COLUMN IF EXISTS pic_reply;
COMMENT ON COLUMN public.mkt_minutes.signed IS 'Intake: each attendee''s, by their People record. Minutes that stand alone: { by: { name, staff, at } — who was done with them —, also: [the same, of whoever else was there], told: [who heard that they can sign] }.';
SELECT public.audit_register('mkt_minutes', 'Marketing meeting minutes', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{title}',
  p_ignore => '{rev,updated_at,updated_by,vals,touched}', p_omit => '{vals,touched,notes}', p_diff => true);

-- No template asks for one any more. What was published stands as it was: minutes were started from it.
UPDATE public.mkt_minutes_templates SET rules = rules || '{"pic": false, "picAll": false}'::jsonb WHERE rules -> 'pic' = 'true'::jsonb OR rules -> 'picAll' = 'true'::jsonb;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_minutes_part(public.mkt_minutes, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_plain(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_bare(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_gaps(public.mkt_minutes) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_note(public.mkt_minutes, public.mkt_minutes, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_has_signed(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_invite(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_minutes_part(public.mkt_minutes, text), public.mkt_minutes_plain(jsonb), public.mkt_minutes_bare(jsonb), public.mkt_minutes_gaps(public.mkt_minutes),
  public.mkt_minutes_note(public.mkt_minutes, public.mkt_minutes, text[]), public.mkt_minutes_has_signed(jsonb, text), public.mkt_minutes_invite(uuid, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_minutes_finish(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_sign_own(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_changed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_minutes_finish(uuid, integer, jsonb), public.mkt_minutes_sign_own(uuid, integer), public.mkt_minutes_changed(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
