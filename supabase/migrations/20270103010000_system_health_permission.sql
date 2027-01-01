-- ============================================================================
-- 20270103010000_system_health_permission.sql
-- System Health, a page of its own in the permission matrix (2027-01-02 — the owner, of the page that shows what the watch
-- outside Venture sees: "先只开给我"; anybody else by a tick of the owner's on People › Permissions).
-- ============================================================================
--
-- 1. The function `system_health` (Admin): View = the page — is Venture up, what is to be fixed, what stopped before.
--    Nothing to write yet.
-- 2. The key `system_health`, scope none: no table's row policy opens on it, and no table is read by it. What the page
--    shows stands with the watch, not in this database (.claude/rules/portal-wide/system-health.md).
-- 3. Who holds it: NOBODY by a title or a role. Ultimate full access is worn by several people and principal@ is shared, so
--    neither is given it here. The owner ticks their own card (Principal view › System Health › View), and whoever else is
--    to read it, a person or a whole template.
-- 4. The tab `pri.system_health` ("System Health", the Principal view) and its page `/system-health`, in the database's copy of
--    the registry — added by name, never seeded whole (production holds rows main does not).
-- Nobody gains or loses anything. No policy is touched. Running it twice changes nothing.

-- ── 1. The function ─────────────────────────────────────────────────────────

INSERT INTO public.permission_functions (key, label, section, actions, scopes, description, sort_order) VALUES
  ('system_health', 'System Health', 'Admin', ARRAY['view'], ARRAY['all'],
   'Whether Venture, its sign-in and its database are up, what is to be fixed and what stopped before, as the watch outside Venture sees them. View = the page.',
   225)
ON CONFLICT (key) DO NOTHING;

-- ── 2. The key ──────────────────────────────────────────────────────────────

INSERT INTO public.permission_defs (key, label, section, scope, description, sort_order) VALUES
  ('system_health', 'System Health', 'Admin', 'none',
   'What the watch outside Venture sees of it. Opened by System Health · View.', 225)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.permission_cell_keys (function_key, action, legacy_key, min_scope, gate) VALUES
  ('system_health', 'view', 'system_health', 'all', NULL)
ON CONFLICT (function_key, action, legacy_key) DO NOTHING;

INSERT INTO public.permission_key_actions (legacy_key, function_key, action) VALUES
  ('system_health', 'system_health', 'view')
ON CONFLICT (legacy_key, function_key, action) DO NOTHING;

-- ── 4. The tab, in the database's copy of the registry ──────────────────────

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/system-health', 'pri.system_health')
ON CONFLICT DO NOTHING;

INSERT INTO public.permission_tab_cells (tab_id, action, cell) VALUES
  ('pri.system_health', 'view', 'system_health.view')
ON CONFLICT DO NOTHING;
