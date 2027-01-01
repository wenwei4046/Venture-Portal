-- The showrooms' visit link asks why (2027-01-01 — the owner: Close Sales "为什么买", Follow Up "为什么还没买", Failed "为什么不买"; "快选必填，打字和语音
-- 不必填"; "文字存进 lead_visits 现成的 purchase_reason"; "Status 后来改了，旧的原因要留着，新的另外写"; "每间店的快选可以不同").
--   showroom_log_fields   three more of the form's own, a showroom each: why_follow_up, why_close_sales, why_not_buying. Asked of its own status
--                         alone, right under it; the question and its choices are Marketing's to change, and hidden it is asked no more.
--   lead_visits           what is pressed stands in `extra` under that key, a status each; what is written in `purchase_reason`, of the status it has.
--   lead_visit_reasons    what was written while it stood at another status, and the day: kept by a trigger, so whichever door changes the status
--                         (the link, Lead View, somebody's AI, the sheet) leaves it behind.
-- A page opened before this came is handed nothing new among its fields (`whys` apart from `fields`) and saves as it did.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_n(p_sig regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION '%: its statement is there % times, not % — production changed since this migration was written', p_sig, v_n, p_times;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

-- ── What was said before ──
CREATE TABLE IF NOT EXISTS public.lead_visit_reasons (
  visit_id uuid NOT NULL REFERENCES public.lead_visits (id) ON DELETE CASCADE,
  status   text NOT NULL CHECK (status IN ('follow_up', 'close_sales', 'not_buying')),
  said     text NOT NULL DEFAULT '' CHECK (length(said) <= 500),
  said_on  date NOT NULL,
  PRIMARY KEY (visit_id, status)
);
ALTER TABLE public.lead_visit_reasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_visit_reasons FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_visit_reasons', 'Lead View showroom visits: why, before', 'Member services', '{}', 'none',
  p_reason => 'Kept by a trigger out of the visit itself, whose own line on the trail has the words and the status they were written for.');

CREATE OR REPLACE FUNCTION public.lead_visit_keeps_reason()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.purchase_reason <> '' OR OLD.extra ? ('why_' || OLD.status) THEN
    INSERT INTO lead_visit_reasons (visit_id, status, said, said_on) VALUES (OLD.id, OLD.status, OLD.purchase_reason, (OLD.updated_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date)
    ON CONFLICT (visit_id, status) DO UPDATE SET said = EXCLUDED.said, said_on = EXCLUDED.said_on;
  ELSE
    DELETE FROM lead_visit_reasons WHERE visit_id = OLD.id AND status = OLD.status;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.lead_visit_keeps_reason() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER lead_visit_keeps_reason AFTER UPDATE OF status ON public.lead_visits
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.lead_visit_keeps_reason();

-- ── The questions: each showroom's own, as the owner wrote them ──
CREATE OR REPLACE FUNCTION public.showroom_log_whys_seed(p_branch text)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE st showroom_log_fields;
BEGIN
  IF EXISTS (SELECT 1 FROM showroom_log_fields WHERE branch = p_branch AND starts_with(key, 'why_')) THEN RETURN; END IF;
  SELECT * INTO st FROM showroom_log_fields WHERE branch = p_branch AND key = 'status';
  UPDATE showroom_log_fields SET sort_order = sort_order + 3 WHERE branch = p_branch AND sort_order > st.sort_order;
  INSERT INTO showroom_log_fields (branch, key, built, label, kind, section, must, sort_order, options)
  SELECT p_branch, 'why_' || w.status, true, w.label, 'many', st.section, true, st.sort_order + w.i, (SELECT jsonb_agg(jsonb_build_object('v', c.x, 'label', c.x) ORDER BY c.i) FROM unnest(w.choices) WITH ORDINALITY c(x, i))
    FROM (VALUES
      (1, 'follow_up', '为什么还没买', ARRAY['价钱', '还在比较', '新家还没好', '要量尺寸或选颜色', '要问家人', '送货时间', '没有喜欢的款', '只是看看', '其他']),
      (2, 'close_sales', '为什么买', ARRAY['款式喜欢', '试了舒服', '价钱', '优惠', '送货时间', 'sales 讲解清楚', '朋友介绍', '其他']),
      (3, 'not_buying', '为什么不买', ARRAY['价钱', '还在比较', '新家还没好', '要量尺寸或选颜色', '要问家人', '送货时间', '没有喜欢的款', '只是看看', '其他'])) w(i, status, label, choices);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_whys_seed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_whys_seed(text) TO service_role;
SELECT public.showroom_log_whys_seed(id) FROM public.showroom_log_shops;
-- A new branch takes its brand's first's, as it takes the rest of the form; one with none to follow starts with these.
SELECT pg_temp.swap_n('public.showroom_log_shop_add(uuid,text,text[],text,text)'::regprocedure,
  $q$  PERFORM showroom_log_fields_seed(v_id);$q$,
  $q$  PERFORM showroom_log_fields_seed(v_id);
  PERFORM showroom_log_whys_seed(v_id);$q$);
-- Their choices are Marketing's, like a field's of its own.
SELECT pg_temp.swap_n('public.showroom_log_field_save(uuid,text,jsonb)'::regprocedure,
  $q$  IF f.key IN ('source', 'status', 'repeat', 'brand', 'products') OR (NOT f.built$q$,
  $q$  IF f.key IN ('source', 'status', 'repeat', 'brand', 'products') OR starts_with(f.key, 'why_') OR (NOT f.built$q$);

-- ── What the link is handed ──
SELECT pg_temp.swap_n('public.showroom_log_home(text,text)'::regprocedure,
  $q$FROM showroom_log_fields x WHERE x.branch = b.id AND x.active),$q$,
  $q$FROM showroom_log_fields x WHERE x.branch = b.id AND x.active AND NOT starts_with(x.key, 'why_')),
    -- Apart from the fields: a page opened before they were asked draws whatever stands among those, and would have all three answered.
    'whys', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'label', x.label, 'kind', x.kind, 'section', x.section, 'must', x.must, 'options', x.options)), '[]'::jsonb) FROM showroom_log_fields x WHERE x.branch = b.id AND x.active AND starts_with(x.key, 'why_')),$q$);
-- Every reason of a visit: of the status it has first, then those it left behind, each with its day. What was pressed goes as it is kept, for the page
-- has each choice's name of today. Written into the function that reads a visit, not a function of its own: one called from another is planned anew
-- for every visit — half a millisecond each, and a salesperson's whole list is read again with every save.
SELECT pg_temp.swap_n('public.showroom_log_visit_json(public.lead_visits)'::regprocedure,
  $q$'by', v.sales_person, 'extra', v.extra)$q$,
  $q$'by', v.sales_person, 'extra', v.extra,
    'whys', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', w.status, 'on', w.said_on, 'said', w.said, 'picks', coalesce(v.extra -> ('why_' || w.status), '[]'::jsonb))) ORDER BY w.said_on DESC NULLS FIRST, w.status), '[]'::jsonb)
               FROM (SELECT v.status, NULL::date said_on, v.purchase_reason said WHERE v.purchase_reason <> '' OR v.extra ? ('why_' || v.status)
                     UNION ALL SELECT r.status, r.said_on, r.said FROM lead_visit_reasons r WHERE r.visit_id = v.id AND r.status <> v.status) w))$q$);

-- ── What it saves ──
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$  fl showroom_log_fields;
BEGIN$q$,
  $q$  fl showroom_log_fields;
  v_why text;
BEGIN$q$);
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$  -- The same customer, the same day, at the same showroom: one visit, whoever served.$q$,
  $q$  -- Why, asked of its status. A page that did not ask sends none, and is not refused for it: what was written stays with the status it was written for.
  IF p ? 'why' THEN
    SELECT x.* INTO fl FROM showroom_log_fields x WHERE x.branch = b.id AND x.key = 'why_' || v_status;
    SELECT coalesce(jsonb_agg(e.x ORDER BY e.i), '[]'::jsonb) INTO v_said
      FROM (SELECT u.x, min(u.i) i FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p #> '{why,picks}') = 'array' THEN p #> '{why,picks}' ELSE '[]'::jsonb END) WITH ORDINALITY u(x, i) GROUP BY u.x) e;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_said) e(x) WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(fl.options) o WHERE o ->> 'v' = e.x) AND NOT coalesce(v_old.extra -> fl.key @> to_jsonb(e.x), false)) THEN
      RAISE EXCEPTION '%: choose from the list.', fl.label USING ERRCODE = '22023';
    END IF;
    IF v_said = '[]'::jsonb AND fl.must AND fl.active THEN RAISE EXCEPTION '%: pick at least one.', fl.label USING ERRCODE = '22023'; END IF;
    v_why := btrim(coalesce(p #>> '{why,said}', ''));
    IF length(v_why) > 500 THEN RAISE EXCEPTION 'That is too long (500 characters at most).' USING ERRCODE = '22023'; END IF;
    v_extra := CASE WHEN v_said = '[]'::jsonb THEN v_extra - fl.key ELSE v_extra || jsonb_build_object(fl.key, v_said) END;
  ELSE
    v_why := CASE WHEN v_status = v_old.status THEN v_old.purchase_reason ELSE coalesce((SELECT r.said FROM lead_visit_reasons r WHERE r.visit_id = p_id AND r.status = v_status), '') END;
  END IF;

  -- The same customer, the same day, at the same showroom: one visit, whoever served.$q$);
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$extra = v_extra, price_offered = v_offer,$q$,
  $q$extra = v_extra, purchase_reason = v_why, price_offered = v_offer,$q$);

-- ── What Lead View and an AI read: the same, and what was pressed by the name the showroom has for it today ──
SELECT pg_temp.swap_n('public.lead_visit_json(public.lead_visits)'::regprocedure,
  $q$'purchaseRemarks', v.purchase_remarks, 'contactId'$q$,
  $q$'purchaseRemarks', v.purchase_remarks,
    'whys', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', w.status, 'on', w.said_on, 'said', w.said, 'picks',
                 coalesce((SELECT jsonb_agg(coalesce((SELECT o ->> 'label' FROM showroom_log_shops b JOIN showroom_log_fields x ON x.branch = b.id AND x.key = 'why_' || w.status, jsonb_array_elements(x.options) o
                                                       WHERE v.outlet_id = ANY (b.outlet_ids) AND o ->> 'v' = p.pick LIMIT 1), p.pick) ORDER BY p.i)
                             FROM jsonb_array_elements_text(v.extra -> ('why_' || w.status)) WITH ORDINALITY p(pick, i)), '[]'::jsonb))) ORDER BY w.said_on DESC NULLS FIRST, w.status), '[]'::jsonb)
               FROM (SELECT v.status, NULL::date said_on, v.purchase_reason said WHERE v.purchase_reason <> '' OR v.extra ? ('why_' || v.status)
                     UNION ALL SELECT r.status, r.said_on, r.said FROM lead_visit_reasons r WHERE r.visit_id = v.id AND r.status <> v.status) w), 'contactId'$q$);

NOTIFY pgrst, 'reload schema';
COMMIT;
