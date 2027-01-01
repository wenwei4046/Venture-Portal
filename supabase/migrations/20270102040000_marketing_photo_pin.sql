-- 20270102040000_marketing_photo_pin.sql
-- 2027-01-02 — Marketing › Product: what Loo asked for after pressing through the first photos of drivers:
--   "when press take down, i want it back to the original place, so that can reselect again"       taken down, a photo is NEW again, not among those not used
--   "for the original space, can press delete right click, then will remove"                       *Delete*: it stands nowhere any more, its files are let go an hour later, and the ERP is not
--                                                                                                  asked for it again
--   "add one pin action, for those we think that is more beauty … ai if want to send to customer,  *Pin*: the homes that are pinned stand first — on the tablets, on a link, on the AI's
--    or sales person want to show customer, then will send this prefer photo first"                card —, whoever changes them
-- Over 20270101200000, 20270101210000, 20270102010000 and 20270101220000.
--
--   mkt_delivery_photos.gone_at       NEW   deleted by hand; its Undo takes that back
--   a home gains pin                  NEW   true, or not there; one in use alone has it
--   mkt_homes_pinned_first()          NEW   a trigger: pinned homes stand first, the rest in the order they had
--   mkt_delivery_press(…)                   + gone (Delete), back (its Undo), pin (p_home.pin true or false, of one in use)
--   mkt_delivery_settle(), mkt_home_kept(…) made anew: one that is not in use any more is new; a home keeps its pin
--   mkt_delivery_book, mkt_delivery_counts, mkt_delivery_leftovers, mkt_shell, ingest_erp_delivery_photos, ingest_erp_delivery_photo   one that is deleted is in none of them
--   mkt_delivery_edit(text, text, text)     one that is deleted takes no change
--   mkt_product_tablet(jsonb)               a pinned home says so to the POS: pinned
-- No row policy is made or changed. Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-photo-pin.mjs.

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

ALTER TABLE public.mkt_delivery_photos ADD COLUMN IF NOT EXISTS gone_at timestamptz;
COMMENT ON COLUMN public.mkt_delivery_photos.gone_at IS 'Deleted by hand (2027-01-02): it stands nowhere any more. An hour later its files are let go; the line stays, and the ERP is not asked for it again.';

-- ── Taken down, it is new again ─────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.mkt_delivery_settle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_now text[];
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.homes IS NOT DISTINCT FROM OLD.homes THEN
    RETURN NULL;
  END IF;
  v_now := ARRAY(SELECT h ->> 'from' FROM jsonb_array_elements(NEW.homes) h WHERE h ? 'from' AND h -> 'ok' = 'true'::jsonb);
  IF EXISTS (SELECT 1 FROM public.mkt_delivery_photos p WHERE p.photo_id = ANY (v_now) AND p.stands = 'use' AND p.model_key <> NEW.model_key) THEN
    RAISE EXCEPTION 'That photo is in use with another product.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_delivery_photos p
     SET stands = 'use', model_key = NEW.model_key, pressed_by = auth.uid(), by_name = CASE WHEN auth.uid() IS NOT NULL THEN public.mkt_actor() END, pressed_at = now(), gone_at = NULL
   WHERE p.photo_id = ANY (v_now) AND p.stands IS DISTINCT FROM 'use';
  -- Back where it came from, to be chosen again: under the product it was in use for too, and where it was turned down for every one of its delivery before, under all of them —
  -- else it would be counted and stand nowhere. Who took it down, and when, is in the history.
  UPDATE public.mkt_delivery_photos p
     SET stands = NULL, model_key = NULL, pressed_by = NULL, by_name = NULL, pressed_at = NULL,
         passed = CASE WHEN EXISTS (SELECT 1 FROM public.mkt_deliveries d CROSS JOIN LATERAL jsonb_array_elements(d.sofas) s
                                     WHERE d.delivery_id = p.delivery_id AND coalesce(s ->> 'modelId', '') <> ALL (array_remove(p.passed, NEW.model_key)))
                       THEN array_remove(p.passed, NEW.model_key) ELSE '{}' END
   WHERE p.stands = 'use' AND p.model_key = NEW.model_key AND p.photo_id <> ALL (v_now);
  RETURN NULL;
END
$fn$;

-- ── Pinned, it stands first ─────────────────────────────────────────────────────────────────────────────────────────

-- A home as it is kept: on its file (`p_file`, mkt_product_file — with what was known of it already), as it was sent. A page that says nothing of its facts, or of its pin, takes
-- neither away.
CREATE OR REPLACE FUNCTION public.mkt_home_kept(p_file jsonb, p_sent jsonb, p_ok boolean)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_facts jsonb := CASE WHEN p_sent ? 'facts' THEN public.mkt_home_facts(p_sent -> 'facts') ELSE p_file -> 'facts' END;
  -- The photo whose Use is being pressed (mkt_delivery_press), else the one it is made of already.
  v_from  text := coalesce(p_file ->> 'from', CASE WHEN nullif(p_sent ->> 'from', '') = current_setting('app.delivery_photo', true) THEN p_sent ->> 'from' END);
  -- Never on a file nobody made for customers: where it was taken may stand in it.
  v_ok    boolean := coalesce(p_ok, false) AND (p_file ? 'pos' OR coalesce(p_file ->> 'path', '') ~ '^product/[0-9a-f-]{36}/home\.jpg$');
BEGIN
  RETURN (p_file - '{facts,from,pin}'::text[]) || jsonb_strip_nulls(jsonb_build_object('from', v_from, 'facts', nullif(v_facts, '{}'::jsonb),
           'pin', CASE WHEN v_ok AND (CASE WHEN p_sent ? 'pin' THEN p_sent -> 'pin' ELSE p_file -> 'pin' END) = 'true'::jsonb THEN true END))
      || jsonb_build_object('area', CASE WHEN v_facts IS NOT NULL THEN coalesce(v_facts ->> 'town', '') ELSE coalesce(p_sent ->> 'area', '') END,
           'lay', CASE WHEN v_facts IS NOT NULL THEN coalesce(v_facts ->> 'layout', '') ELSE coalesce(p_sent ->> 'lay', '') END, 'say', coalesce(p_sent ->> 'say', ''), 'ok', v_ok);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_homes_pinned_first()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW.homes @> '[{"pin": true}]'::jsonb THEN
    NEW.homes := (SELECT jsonb_agg(e.v ORDER BY e.v @> '{"pin": true}'::jsonb DESC, e.o) FROM jsonb_array_elements(NEW.homes) WITH ORDINALITY e(v, o));
  END IF;
  RETURN NEW;
END
$fn$;
CREATE OR REPLACE TRIGGER mkt_homes_pinned_first BEFORE INSERT OR UPDATE OF homes ON public.mkt_product_stories
  FOR EACH ROW EXECUTE FUNCTION public.mkt_homes_pinned_first();

SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
  $q$'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true)
                                   || CASE WHEN jsonb_typeof$q$,
  $q$'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true)
                                   || CASE WHEN h.v @> '{"pin": true}'::jsonb THEN '{"pinned": true}'::jsonb ELSE '{}'::jsonb END
                                   || CASE WHEN jsonb_typeof$q$);

-- ── Pressed ─────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$p_do NOT IN ('use', 'no', 'new', 'facts') OR length(v_row) > 64 OR (p_do IN ('use', 'facts') AND$q$,
  $q$p_do NOT IN ('use', 'no', 'new', 'facts', 'pin', 'gone', 'back') OR length(v_row) > 64 OR (p_do IN ('use', 'facts', 'pin') AND$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$OR (p_do = 'facts' AND v_p.stands IS DISTINCT FROM 'use') OR$q$,
  $q$OR (p_do IN ('facts', 'pin') AND v_p.stands IS DISTINCT FROM 'use') OR (p_do = 'gone' AND v_p.stands = 'use') OR (p_do <> 'back' AND v_p.gone_at IS NOT NULL) OR$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$CASE WHEN h.v ->> 'from' = p_photo THEN h.v || jsonb_build_object('facts', coalesce(p_home -> 'facts', '{}'::jsonb)) ELSE h.v END$q$,
  $q$CASE WHEN h.v ->> 'from' IS DISTINCT FROM p_photo THEN h.v WHEN p_do = 'pin' THEN h.v || jsonb_build_object('pin', p_home -> 'pin')
                                       ELSE h.v || jsonb_build_object('facts', coalesce(p_home -> 'facts', '{}'::jsonb)) END$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$WHERE p_do = 'facts' OR h.v ->> 'from' IS DISTINCT FROM p_photo$q$,
  $q$WHERE p_do IN ('facts', 'pin') OR h.v ->> 'from' IS DISTINCT FROM p_photo$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$ELSIF p_do = 'new' THEN$q$,
  $q$ELSIF p_do IN ('gone', 'back') THEN
    UPDATE public.mkt_delivery_photos p SET gone_at = CASE WHEN p_do = 'gone' THEN now() END WHERE p.photo_id = p_photo;
  ELSIF p_do = 'new' THEN$q$);

-- ── Deleted, it is in no list, and not asked for again ──────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_delivery_counts()',
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL)$q$,
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL AND p.gone_at IS NULL)$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_counts()',
  $q$WHERE p.stands = 'no' AND p.off_at IS NULL AND p.path IS NOT NULL)$q$,
  $q$WHERE p.stands = 'no' AND p.off_at IS NULL AND p.path IS NOT NULL AND p.gone_at IS NULL)$q$);
SELECT pg_temp.swap_check('public.mkt_shell()',
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL) ELSE 0 END$q$,
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL AND p.gone_at IS NULL) ELSE 0 END$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_book(text, text, integer)',
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL
                      AND (p_key IS NULL$q$,
  $q$WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL AND p.gone_at IS NULL
                      AND (p_key IS NULL$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_book(text, text, integer)',
  $q$(p_tab = 'use' OR (p.off_at IS NULL AND p.path IS NOT NULL))$q$,
  $q$(p_tab = 'use' OR (p.off_at IS NULL AND p.path IS NOT NULL AND p.gone_at IS NULL))$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_book(text, text, integer)',
  $q$(p.photo_id = ANY (v_ids) OR (p.path IS NOT NULL AND p.off_at IS NULL))$q$,
  $q$(p.photo_id = ANY (v_ids) OR (p.path IS NOT NULL AND p.off_at IS NULL AND p.gone_at IS NULL))$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_edit(text, text, text)',
  $q$IF v_p.stands = 'use' OR v_p.edit IS DISTINCT FROM p_was THEN$q$,
  $q$IF v_p.stands = 'use' OR v_p.gone_at IS NOT NULL OR v_p.edit IS DISTINCT FROM p_was THEN$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_leftovers(integer)',
  $q$OR (x.stands = 'no' AND x.pressed_at < now() - interval '90 days'))$q$,
  $q$OR (x.stands = 'no' AND x.pressed_at < now() - interval '90 days') OR x.gone_at < now() - interval '1 hour')$q$);
SELECT pg_temp.swap_check('public.ingest_erp_delivery_photos(jsonb)',
  $q$AND p.path IS NULL AND p.off_at IS NULL AND p.stands IS NULL AND coalesce$q$,
  $q$AND p.path IS NULL AND p.off_at IS NULL AND p.stands IS NULL AND p.gone_at IS NULL AND coalesce$q$);
SELECT pg_temp.swap_check('public.ingest_erp_delivery_photo(text, text)',
  $q$ELSIF v_p.path IS NOT NULL OR v_p.stands IS NOT NULL THEN$q$,
  $q$ELSIF v_p.path IS NOT NULL OR v_p.stands IS NOT NULL OR v_p.gone_at IS NOT NULL THEN$q$);

REVOKE ALL ON FUNCTION public.mkt_homes_pinned_first() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
