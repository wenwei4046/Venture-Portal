-- ============================================================================
-- 20261203120000_payroll_pays_every_provisioned_department.sql
-- HR › Payroll › Submit to Finance pays a person in ANY provisioned department (2026-12-03 — HR, November's
-- Submit to Finance · 29 refused: "… (Lead Department) is in a department that has no payroll bucket — move them to
-- a paying department first"; the user kept the person in Lead Department and asked for the system to pay it).
-- ============================================================================
--
-- Lead Department was added on 2 Nov and provisioned (segment `lead_department`, pool GL 1110, billing mode
-- `lead_department_attribution`), but `payroll_bucket` knew five departments by name (marketing, hr, finance,
-- director_office, it) plus the commission departments, so every other department's person had no bucket and the
-- whole batch was refused. Everything after the bucket already goes by the department's own segment:
-- `payroll_batch_pool_parts` (Finance's funding breakdown → `dept_pool_lead_department`), `apply_pool_adjustment`
-- (finds the pool by its segment), `payroll_batch_segment_sums` (the accrual JV's segment). What did not:
--
-- 1. payroll_bucket — a provisioned department that is none of the named ones (and not the Director department,
--    whose people are paid on Director Salary, nor an unprovisioned one) is bucket `other`. Production's body
--    (md5 ab13d78d…) with that one line added before ELSE.
-- 2. payroll_batch_lines.bucket — its CHECK takes `other`.
-- 3. The totals. A batch keeps one total a bucket and `total_amount` is their sum — what the funding request asks
--    Finance for. An `other` person's CTC had no column, so it would have been left out of the money asked for.
--    payroll_batches.other_total / payroll_runs.other_opex_total, both in `total_amount` (SET EXPRESSION — the
--    columns and their grants stay); payroll_submit_batch fills and adds it, payroll_send_back_batch takes it off.
--    Production's bodies (payroll_submit_batch md5 a2332147…, payroll_send_back_batch md5 cb9f2dcd…) with ONE
--    statement swapped each place (pg_temp.swap_check, as 20261025051700).
--
-- Nothing already submitted changes: every existing batch and run has other_total 0, so total_amount is the same.
-- Running it twice changes nothing. PGlite: tests/revenue-payroll-sql/validate-payroll-other-department.mjs.

BEGIN;

-- ── 0. Production as this was written against ──────────────────────────────

DO $$
BEGIN
  -- Production's body, or this file's already (a second run).
  IF (SELECT md5(replace(prosrc, E'\r', '')) FROM pg_proc WHERE oid = 'public.payroll_bucket(text,text,text)'::regprocedure)
     <> 'ab13d78d448a0088adda114d75391f11'
     AND strpos((SELECT prosrc FROM pg_proc WHERE oid = 'public.payroll_bucket(text,text,text)'::regprocedure), '''other''') = 0 THEN
    RAISE EXCEPTION 'payroll_bucket changed in production since this migration was written — compare production''s body first';
  END IF;
  IF (SELECT md5(replace(prosrc, E'\r', '')) FROM pg_proc WHERE oid = 'public.payroll_submit_batch(date,integer,numeric)'::regprocedure)
     <> 'a23321478f6f5bbb249ae2a2e4fc866e'
     AND strpos((SELECT prosrc FROM pg_proc WHERE oid = 'public.payroll_submit_batch(date,integer,numeric)'::regprocedure), 'other_total') = 0 THEN
    RAISE EXCEPTION 'payroll_submit_batch changed in production since this migration was written — compare production''s body first';
  END IF;
  IF (SELECT md5(replace(prosrc, E'\r', '')) FROM pg_proc WHERE oid = 'public.payroll_send_back_batch(uuid,text)'::regprocedure)
     <> 'cb9f2dcd7372dfa768920aa65e79227e'
     AND strpos((SELECT prosrc FROM pg_proc WHERE oid = 'public.payroll_send_back_batch(uuid,text)'::regprocedure), 'other_total') = 0 THEN
    RAISE EXCEPTION 'payroll_send_back_batch changed in production since this migration was written — compare production''s body first';
  END IF;
END
$$;

-- ── 1. Any provisioned department has a bucket ─────────────────────────────

CREATE OR REPLACE FUNCTION public.payroll_bucket(p_segment_key text, p_payroll_source text, p_row_source text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
    SELECT CASE
        WHEN p_segment_key = 'marketing'       THEN 'marketing'
        WHEN p_segment_key = 'hr'              THEN 'hr'
        WHEN p_segment_key = 'finance'         THEN 'finance'
        WHEN p_segment_key = 'director_office' THEN 'director_office'
        WHEN p_segment_key = 'it'              THEN 'it'
        WHEN p_payroll_source = 'commission' OR p_row_source = 'commission' THEN 'revenue'
        WHEN p_segment_key IS NOT NULL AND p_segment_key NOT IN ('director', 'corporate') THEN 'other'
        ELSE NULL
    END;
$function$;

-- ── 2. A batch line may be `other` ─────────────────────────────────────────

ALTER TABLE public.payroll_batch_lines DROP CONSTRAINT IF EXISTS payroll_batch_lines_bucket_check;
ALTER TABLE public.payroll_batch_lines ADD CONSTRAINT payroll_batch_lines_bucket_check
  CHECK (bucket IN ('marketing', 'hr', 'finance', 'director_office', 'it', 'revenue', 'director', 'other'));

-- ── 3. Its CTC is in the totals ────────────────────────────────────────────

ALTER TABLE public.payroll_batches ADD COLUMN IF NOT EXISTS other_total DECIMAL(15, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.payroll_batches ALTER COLUMN total_amount SET EXPRESSION AS
  (marketing_total + hr_total + finance_total + director_office_total + it_total + revenue_total + director_total + other_total);

ALTER TABLE public.payroll_runs ADD COLUMN IF NOT EXISTS other_opex_total DECIMAL(15, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.payroll_runs ALTER COLUMN total_amount SET EXPRESSION AS
  (marketing_opex_total + hr_opex_total + finance_opex_total + director_salary_total + director_office_total
   + it_opex_total + revenue_opex_total + other_opex_total);

COMMENT ON COLUMN public.payroll_batches.other_total IS
  'CTC of the batch''s people in a provisioned department with no column of its own (bucket other, e.g. Lead Department) — part of total_amount.';
COMMENT ON COLUMN public.payroll_runs.other_opex_total IS
  'Σ standing batches'' other_total — part of total_amount.';

-- ── 4. Submit fills it, Send back takes it off ────────────────────────────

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
  -- The old statement, every run of whitespace matching any run.
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

SELECT pg_temp.swap_check('public.payroll_submit_batch(date,integer,numeric)'::regprocedure,
$old$marketing_total, hr_total, finance_total, director_office_total, it_total, revenue_total, director_total,
        departments,$old$,
$new$marketing_total, hr_total, finance_total, director_office_total, it_total, revenue_total, director_total, other_total,
        departments,$new$);

SELECT pg_temp.swap_check('public.payroll_submit_batch(date,integer,numeric)'::regprocedure,
$old$coalesce(sum(ctc) FILTER (WHERE bucket = 'director'), 0),$old$,
$new$coalesce(sum(ctc) FILTER (WHERE bucket = 'director'), 0),
           coalesce(sum(ctc) FILTER (WHERE bucket = 'other'), 0),$new$);

SELECT pg_temp.swap_check('public.payroll_submit_batch(date,integer,numeric)'::regprocedure,
$old$director_salary_total = r.director_salary_total + b.director_total$old$,
$new$director_salary_total = r.director_salary_total + b.director_total,
           other_opex_total      = r.other_opex_total      + b.other_total$new$);

SELECT pg_temp.swap_check('public.payroll_send_back_batch(uuid,text)'::regprocedure,
$old$director_salary_total = r.director_salary_total - v_batch.director_total$old$,
$new$director_salary_total = r.director_salary_total - v_batch.director_total,
           other_opex_total      = r.other_opex_total      - v_batch.other_total$new$);

-- ── What landed is what this file says ─────────────────────────────────────

DO $$
DECLARE
  v_submit text := (SELECT prosrc FROM pg_proc WHERE oid = 'public.payroll_submit_batch(date,integer,numeric)'::regprocedure);
  v_back   text := (SELECT prosrc FROM pg_proc WHERE oid = 'public.payroll_send_back_batch(uuid,text)'::regprocedure);
BEGIN
  IF public.payroll_bucket('lead_department', 'imported', 'imported') IS DISTINCT FROM 'other'
     OR public.payroll_bucket('director', 'imported', 'imported') IS NOT NULL
     OR public.payroll_bucket(NULL, 'imported', 'imported') IS NOT NULL
     OR public.payroll_bucket('hr', 'imported', 'imported') IS DISTINCT FROM 'hr'
     OR public.payroll_bucket('revenue_department', 'commission', 'commission') IS DISTINCT FROM 'revenue' THEN
    RAISE EXCEPTION 'payroll_bucket did not land as this file says';
  END IF;
  IF strpos(v_submit, 'director_total, other_total,') = 0
     OR strpos(v_submit, 'FILTER (WHERE bucket = ''other'')') = 0
     OR strpos(v_submit, 'r.other_opex_total      + b.other_total') = 0 THEN
    RAISE EXCEPTION 'payroll_submit_batch did not land as this file says';
  END IF;
  IF strpos(v_back, 'r.other_opex_total      - v_batch.other_total') = 0 THEN
    RAISE EXCEPTION 'payroll_send_back_batch did not land as this file says';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = 'public.payroll_submit_batch(date,integer,numeric)'::regprocedure) IS NOT TRUE
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.payroll_send_back_batch(uuid,text)'::regprocedure) IS NOT TRUE THEN
    RAISE EXCEPTION 'a payroll function lost SECURITY DEFINER';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payroll_batches WHERE other_total <> 0)
     OR EXISTS (SELECT 1 FROM public.payroll_runs WHERE other_opex_total <> 0) THEN
    RAISE EXCEPTION 'an existing batch or run gained an other total';
  END IF;
END
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
