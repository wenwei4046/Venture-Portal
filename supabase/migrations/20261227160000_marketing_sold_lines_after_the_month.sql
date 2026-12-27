-- 20261227160000_marketing_sold_lines_after_the_month.sql
-- 2026-12-27 — Marketing View v2, Billing: what its review found once it was live. 20261227100000 is applied and stays as it is.
--
--   1. A LINE THAT WAS NOT SUBMITTED IS PUT RIGHT AFTER ITS MONTH HAS TURNED TOO. One put on by mistake in December had no way off on 1 January, its
--      price no box, and *Submit bill* took it along to Finance. A month gone by is changed as this one is, until it — or one after it — is
--      submitted. Before one that is submitted a price stays: another there would be another for the months after that one too, unseen, on the day it
--      was given as on any other. Where the line has none it is still given one, and that one put right that day: its bill could never go
--      otherwise, and the months after have a price of their own by then.
--   2. OVER HOW MANY MONTHS, PICKED ON ONE THEY WOULD NOT REACH: `first` goes with `over`, and the line begins there, its price with it. *All at once*,
--      picked in January on a line begun in December, moved the whole of its price into December, off the page.
--   3. A BILL SOMEBODY SUBMITTED MEANWHILE AT ANOTHER AMOUNT IS SAID (PT409), no longer passed over: the page said *submitted RM 1,900* of a bill of RM 3,000.
--      And the page gives each bill its id, as it gives a line its own: where an answer was lost it knows its own from somebody else's.
--   4. A LINE ASKED FOR AGAIN WHILE ITS FIRST REQUEST WAS STILL ON ITS WAY is answered with that one. It was refused (23505), and the page took it off.
--
-- Each function starts from PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs), a statement swapped at a time
-- (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--   mkt_sold_add      a46e20c4  4
--   mkt_sold_save     b02fea7a  1, 2
--   mkt_sold_cut      10d01508  1: it had a check that the month has not gone by; that nothing from it on is submitted it asks already
--   mkt_bill_confirm  523d4b31  3
-- The app that runs until then calls them as it did: `seen` may be a line's amount alone, and `first` is asked of nobody.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-sold-lines.mjs.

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

-- ── 1. Until it, or a month after it, is submitted ──────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_sold_cut(uuid,integer,date)',
$q$public.mkt_sold_hold(p_id, p_rev);
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_billed date$q$,
$q$public.mkt_sold_hold(p_id, p_rev);
  v_billed date$q$);
SELECT pg_temp.swap_check('public.mkt_sold_cut(uuid,integer,date)',
$q$IF v_month < v_today - (extract(day FROM v_today)::integer - 1) THEN
    RAISE EXCEPTION '% has gone by: it stays as it is.', to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
  END IF;
  -- To submit a line changes nothing of the line itself: its count says nothing of it.$q$,
$q$-- From a month gone by too (2026-12-27). To submit a line changes nothing of the line itself: its count says nothing of it.$q$);

SELECT pg_temp.swap_check('public.mkt_sold_save(uuid,integer,jsonb)',
$q$-- A month gone by is read, not changed: another price there would be another price for every month after it not submitted yet.
    IF v_at < v_now AND EXISTS (SELECT 1 FROM (SELECT pr.month, pr.amount, pr.given_on FROM public.mkt_sold_prices pr
                                                WHERE pr.sold_id = v_d.id AND pr.month <= v_month ORDER BY pr.month DESC LIMIT 1) x
                                 WHERE x.amount IS NOT NULL AND NOT (x.month = v_month AND x.given_on = v_today)) THEN
      RAISE EXCEPTION '% has gone by: its price stays.', to_char(v_at, 'Mon YYYY') USING ERRCODE = '22023';
    END IF;$q$,
$q$-- Before a month submitted a price stays: another there would be another for the months after that one too, unseen. Where there is none it is given
    -- one, and that one put right that day — as long as those months have one of their own.
    IF v_billed > v_month AND EXISTS (
         SELECT 1 FROM (SELECT pr.month, pr.amount, pr.given_on FROM public.mkt_sold_prices pr
                         WHERE pr.sold_id = v_d.id AND pr.month <= v_month ORDER BY pr.month DESC LIMIT 1) x
          WHERE x.amount IS NOT NULL AND NOT (x.month = v_month AND x.given_on = v_today AND EXISTS (
                  SELECT 1 FROM public.mkt_sold_prices s WHERE s.sold_id = v_d.id AND s.month > v_month AND s.month <= v_billed))) THEN
      RAISE EXCEPTION '% is submitted already: the price before it stays.', to_char(v_billed, 'Mon YYYY') USING ERRCODE = '22023';
    END IF;$q$);
COMMENT ON COLUMN public.mkt_sold_prices.given_on IS 'The office''s day it was given: one given to a month that had none, before a month submitted already, is put right on that day alone.';

-- ── 2. Over how many months, from the month it is picked on ─────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_sold_save(uuid,integer,jsonb)',
$q$v_d.over_months := (v_patch ->> 'over')::integer;
    -- The whole of its price, over these months: stopped before, it would bill a part of it alone.
    v_d.last_month := NULL;
  END IF;$q$,
$q$v_d.over_months := (v_patch ->> 'over')::integer;
    -- The whole of its price, over these months: stopped before, it would bill a part of it alone.
    v_d.last_month := NULL;
    IF v_patch ? 'first' THEN
      -- Picked on a month they would not reach: it begins there, its price with it.
      IF coalesce(v_patch ->> 'first', '') !~ v_first THEN
        RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
      END IF;
      v_month := (v_patch ->> 'first')::date;
      IF v_month < v_d.first_month OR v_month > (v_now + interval '12 months')::date THEN
        RAISE EXCEPTION 'From a month it is billed in, at most a year ahead.' USING ERRCODE = '22023';
      END IF;
      UPDATE public.mkt_sold_prices SET month = v_month WHERE sold_id = v_d.id AND month = v_d.first_month;
      v_d.first_month := v_month;
    END IF;
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_sold_save(uuid,integer,jsonb)',
$q$SET note = v_d.note, kind = v_d.kind, over_months = v_d.over_months,$q$,
$q$SET note = v_d.note, kind = v_d.kind, first_month = v_d.first_month, over_months = v_d.over_months,$q$);

-- ── 3. What this press submitted, and what somebody else had ────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_bill_confirm(date,uuid[],jsonb)',
$q$v_out    jsonb := '[]'::jsonb;$q$,
$q$v_out    jsonb := '[]'::jsonb;
  v_page   jsonb;
  v_seen   numeric;
  v_there  public.mkt_bills;$q$);
SELECT pg_temp.swap_check('public.mkt_bill_confirm(date,uuid[],jsonb)',
$q$FOR v_id IN SELECT DISTINCT x FROM unnest(p_projects) x ORDER BY x LOOP$q$,
$q$FOR v_id IN SELECT DISTINCT x FROM unnest(p_projects) x ORDER BY x LOOP
    -- What stood on the page of it: {amount, bill}, `bill` the id the page gives its bill — or the amount alone.
    v_page := p_seen -> v_id::text;
    v_seen := (CASE jsonb_typeof(v_page) WHEN 'object' THEN v_page ->> 'amount' ELSE v_page #>> '{}' END)::numeric;$q$);
SELECT pg_temp.swap_check('public.mkt_bill_confirm(date,uuid[],jsonb)',
$q$CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_bills b WHERE coalesce(b.sold_id, b.project_id) = v_id AND b.month = v_month AND b.status = 'confirmed');$q$,
$q$SELECT * INTO v_there FROM public.mkt_bills b WHERE coalesce(b.sold_id, b.project_id) = v_id AND b.month = v_month AND b.status = 'confirmed';
    IF FOUND THEN
      -- Submitted already: at the amount on the page nothing is left to do; at another one the page does not know of it.
      IF v_page IS NOT NULL AND v_seen IS DISTINCT FROM v_there.amount THEN
        RAISE EXCEPTION '% submitted % already, at RM %: nothing more was submitted.',
          coalesce((SELECT u.name FROM public.users u WHERE u.id = v_there.confirmed_by), v_there.confirmed_name), v_called,
          trim(to_char(v_there.amount, 'FM999,999,999,999,990.00')) USING ERRCODE = 'PT409';
      END IF;
      CONTINUE;
    END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_bill_confirm(date,uuid[],jsonb)',
$q$IF p_seen ? v_id::text AND (p_seen ->> v_id::text)::numeric IS DISTINCT FROM v_amount THEN$q$,
$q$IF v_page IS NOT NULL AND v_seen IS DISTINCT FROM v_amount THEN$q$);
SELECT pg_temp.swap_check('public.mkt_bill_confirm(date,uuid[],jsonb)',
$q$INSERT INTO public.mkt_bills (project_id, sold_id, month, subsidiary_id, amount, words, confirmed_by, confirmed_name)
    VALUES (CASE WHEN NOT v_sold THEN v_id END,$q$,
$q$INSERT INTO public.mkt_bills (id, project_id, sold_id, month, subsidiary_id, amount, words, confirmed_by, confirmed_name)
    VALUES (coalesce((v_page ->> 'bill')::uuid, gen_random_uuid()), CASE WHEN NOT v_sold THEN v_id END,$q$);

-- ── 4. Asked twice at once ──────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_sold_add(uuid,uuid,uuid,date)',
$q$RETURNING * INTO v_d;
  INSERT INTO public.mkt_sold_prices (sold_id, month, amount) VALUES (v_d.id, v_month, nullif(v_pv.price, 0));$q$,
$q$ON CONFLICT (id) DO NOTHING
  RETURNING * INTO v_d;
  IF NOT FOUND THEN
    -- Its first request was on its way still when this one looked for it, and has put it there since: that one, as it stands.
    RETURN public.mkt_sold_add(p_id, p_sub, p_product, p_month);
  END IF;
  INSERT INTO public.mkt_sold_prices (sold_id, month, amount) VALUES (v_d.id, v_month, nullif(v_pv.price, 0));$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
