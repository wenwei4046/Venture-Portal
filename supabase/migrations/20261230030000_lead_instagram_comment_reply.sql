-- Instagram comments answered from the Inbox, and their writers named (2026-12-30 — Meta granted
-- `instagram_manage_comments`): the 5-minute check fills the name of a comment kept before it was known, and a comment
-- answered goes on as the person's Instagram chat, as Facebook's goes on in Messenger.

-- The bodies as they are live, one condition each.
DO $do$
DECLARE
  r record;
  def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.lead_sync_comments(text,jsonb)', $a$  FOR t IN SELECT * FROM jsonb_array_elements(p_threads) LOOP$a$, $b$  UPDATE public.lead_contacts c SET name = left(btrim(x.name), 80)
    FROM jsonb_to_recordset(p_threads) AS x(id text, name text)
   WHERE c.channel = 'comment' AND c.page_id = p_page AND c.external_id = x.id AND c.name = '' AND btrim(coalesce(x.name, '')) <> '';
  FOR t IN SELECT * FROM jsonb_array_elements(p_threads) LOOP$b$),
    ('public.lead_comment_to_chat(bigint,text,text)', $a$WHERE x.channel = 'messenger' AND x.page_id$a$, $b$WHERE x.channel = CASE WHEN c.comment_ig THEN 'instagram' ELSE 'messenger' END AND x.page_id$b$),
    ('public.lead_comment_to_chat(bigint,text,text)', $a$'Answered in Messenger — this customer has a Messenger chat already'$a$,
      $b$CASE WHEN c.comment_ig THEN 'Answered on Instagram — this customer has an Instagram chat already' ELSE 'Answered in Messenger — this customer has a Messenger chat already' END$b$),
    ('public.lead_comment_to_chat(bigint,text,text)', $a$SET channel = 'messenger',$a$, $b$SET channel = CASE WHEN c.comment_ig THEN 'instagram' ELSE 'messenger' END,$b$),
    ('public.lead_comment_to_chat(bigint,text,text)', $a$'Answered in Messenger — the comment goes on as a Messenger chat'$a$,
      $b$CASE WHEN c.comment_ig THEN 'Answered on Instagram — the comment goes on as an Instagram chat' ELSE 'Answered in Messenger — the comment goes on as a Messenger chat' END$b$)
  ) AS x(fn, old, new) LOOP
    def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r\n', E'\n');
    CONTINUE WHEN position(r.new IN def) > 0;
    IF (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 THEN
      RAISE EXCEPTION '% is not the one this migration was written for', r.fn;
    END IF;
    EXECUTE replace(def, r.old, r.new);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
