-- "OPTION 1" TYPED IS THE FIRST BUTTON (2026-12-23 — a customer answered a template's buttons with "Option 1, mattress
-- specifications information!!" and the template stopped; the user, offered it: "要，开始做"). A bare number already picked
-- an option; now so does one said as an option: Option 1 · 方案一 · Choice 2 · Pilihan 2 · 1️⃣ · 1. · 选2 · 第二个 · No. 2.
-- After the word option (方案, 选项, choice, pilihan) more words may follow; with the others the number is the whole
-- message ("No. 12, Jalan …" is an address, "1 set" a quantity). Two different numbers ("option 1 or 2?") stay with
-- Customer Service, as before. Twin in the app: typedNumber (lib/leads/template.ts).
--
-- PRODUCTION's lead_flow_question (md5 bf4dfab4…, = mig 20261112100000's), one line swapped, found once.

CREATE OR REPLACE FUNCTION public.lead_flow_typed(p_body text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v text := btrim(regexp_replace(translate(coalesce(p_body, ''), '０１２３４５６７８９零〇一幺二两三四五六七八九', '01234567890011223456789'), E'[\uFE0F\u20E3*_]', '', 'g'));
  v_word text := '(?:option|opt|choice|pilihan|方案|选项|選項)';
  m text[];
BEGIN
  m := regexp_match(v, '^(?:i\s*(?:want|choose|pick|prefer|like|would like)\s+|我?(?:想|要|选|選)*\s*)' || v_word || '\s*[:：#.-]?\s*(\d{1,2})(?!\d)(.*)$', 'is');
  IF m IS NOT NULL THEN
    IF m[2] ~* ('(or|and|vs|[&+/,，、和跟或]|还是|還是|' || v_word || ')\s*(?:' || v_word || ')?\s*[:：#.-]?\s*\d{1,2}(?!\d)') THEN
      RETURN p_body;
    END IF;
    RETURN m[1];
  END IF;
  m := regexp_match(v, '^(?:我?(?:选择|選擇|选|選)\s*第?|第)\s*(\d{1,2})\s*(?:个|個|号|號|项|項)?(?:方案|选项|選項)?\s*[.。!！]*$');
  IF m IS NULL THEN
    m := regexp_match(v, '^(?:[(（]|#|no\.\s*|number\s+|nombor\s+)?\s*(\d{1,2})\s*[.)）、。!！]*$', 'i');
  END IF;
  RETURN coalesce(m[1], p_body);
END
$$;
REVOKE ALL ON FUNCTION public.lead_flow_typed(text) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  v_sig regprocedure := 'public.lead_flow_question(uuid,public.lead_flows,jsonb,text)'::regprocedure;
  v_old text := $$v_norm := translate(coalesce(p_body, ''),$$;
  v_new text := $$v_norm := translate(coalesce(public.lead_flow_typed(p_body), ''),$$;
  v_src text;
  v_def text;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_sig;
  IF position(v_new IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) IS DISTINCT FROM 'bf4dfab41105318db65f77bd722859c9' THEN
    RAISE EXCEPTION '%: not the body this migration was written against (md5 %) — compare it with production first', v_sig, md5(v_src);
  END IF;
  v_def := pg_get_functiondef(v_sig);
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION '%: the text to swap is not there exactly once', v_sig;
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$do$;
