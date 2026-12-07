-- ============================================================================
-- 20261207100000_marketing_minutes_locked_optional.sql
-- The Minutes Builder: every field but the Title may be Required or Optional (the user, 2026-12-07, of the project link,
-- the attendees and the signatures: "都可以选择 required or optional"). The project link and the attendees stay locked —
-- never removed, renamed or retyped — but a lock no longer forces Required.
--   mkt_minutes_check    'req' is what was sent (a Title never) — no longer `v_lock OR …`.
--   mkt_minutes_missing  asks a field only when it is required — no longer when it is locked.
-- Both swapped in place in production's body, refused if it moved. mkt_minutes_locks_kept never asked `req`.
-- Templates and versions keep the req they hold (true for every locked field until a manager turns it off).
-- ============================================================================

CREATE OR REPLACE FUNCTION pg_temp.swap(p_fn regprocedure, p_pairs text[][])
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_def text := pg_get_functiondef(p_fn);
  i     integer;
BEGIN
  FOR i IN 1 .. array_length(p_pairs, 1) LOOP
    IF (length(v_def) - length(replace(v_def, p_pairs[i][1], ''))) <> length(p_pairs[i][1]) THEN
      RAISE EXCEPTION '%: not the body this migration was written against (%).', p_fn, p_pairs[i][1];
    END IF;
    v_def := replace(v_def, p_pairs[i][1], p_pairs[i][2]);
  END LOOP;
  EXECUTE v_def;
END
$$;

DO $do$
BEGIN
  IF pg_get_functiondef('public.mkt_minutes_check(jsonb,jsonb,boolean)'::regprocedure) LIKE '%''req'', v_lock OR%' THEN
    PERFORM pg_temp.swap('public.mkt_minutes_check(jsonb,jsonb,boolean)'::regprocedure, ARRAY[
      [$o$'req', v_lock OR (v_type <> 'Title' AND coalesce(v_f ->> 'req', '') = 'true'),$o$,
       $n$'req', v_type <> 'Title' AND coalesce(v_f ->> 'req', '') = 'true',$n$]
    ]);
  END IF;
  IF pg_get_functiondef('public.mkt_minutes_missing(jsonb,jsonb)'::regprocedure) LIKE '%(v_f -> ''lock'') = ''true''::jsonb%' THEN
    PERFORM pg_temp.swap('public.mkt_minutes_missing(jsonb,jsonb)'::regprocedure, ARRAY[
      [$o$CONTINUE WHEN NOT (coalesce((v_f -> 'req') = 'true'::jsonb, false) OR coalesce((v_f -> 'lock') = 'true'::jsonb, false));$o$,
       $n$CONTINUE WHEN NOT coalesce((v_f -> 'req') = 'true'::jsonb, false);$n$]
    ]);
  END IF;
END
$do$;

NOTIFY pgrst, 'reload schema';
