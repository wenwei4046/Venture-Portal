-- The AI connector's catalogue (2026-12-24; the owner: "build a ai connecter … mcp … to read and access all the function by
-- using ai agent"). What an AI agent may ask for, read live from the database's own catalogue, so a new table or read
-- function is there the day its migration lands and a dropped one is gone: every table and view a session may SELECT, with
-- the columns it may SELECT, and every function a session may call that cannot write (STABLE / IMMUTABLE).
--
-- NAMES only, never a row: what each one answers is still RLS's and the function's own to decide, under the caller's session.
-- SECURITY INVOKER. Refuses anybody without Ultimate full access (view_switch), the connector's own gate
-- (src/lib/mcp/caller.ts).
create or replace function public.ai_connector_catalogue()
returns jsonb
language plpgsql
stable
security invoker
set search_path to 'public'
as $function$
begin
  if public.has_perm('view_switch') is distinct from true then
    raise exception 'The AI connector is for Ultimate full access.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', c.relname,
               'about', obj_description(c.oid, 'pg_class'),
               'columns', (
                 select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod)) order by a.attnum)
                   from pg_attribute a
                  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                    and has_column_privilege('authenticated', c.oid, a.attnum, 'select'))
             ) order by c.relname)
        from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
         and has_any_column_privilege('authenticated', c.oid, 'select')), '[]'::jsonb),
    'functions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', p.proname,
               'about', obj_description(p.oid, 'pg_proc'),
               'returns_rows', p.proretset,
               'args', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'name', p.proargnames[i.n],
                          'type', format_type(p.proargtypes[i.n - 1], null),
                          'required', i.n <= p.pronargs - p.pronargdefaults) order by i.n)
                   from generate_series(1, p.pronargs) as i(n)), '[]'::jsonb)
             ) order by p.proname, p.oid)
        from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.provolatile <> 'v'
         and p.prorettype <> 'trigger'::regtype
         and has_function_privilege('authenticated', p.oid, 'execute')
         -- An extension's own (btree_gist's 188) are nobody's report.
         and not exists (select 1 from pg_depend d
                          where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')), '[]'::jsonb),
    'enums', coalesce((
      select jsonb_object_agg(t.typname, (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))
        from pg_type t
       where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'), '{}'::jsonb)
  );
end;
$function$;

revoke all on function public.ai_connector_catalogue() from public, anon;
grant execute on function public.ai_connector_catalogue() to authenticated;
