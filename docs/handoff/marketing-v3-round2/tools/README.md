# The integrator's tools (27 Dec 2026)

Scripts of one working day, not a product: read the first lines of each before use. They carry the OLD PC's scratchpad path
(C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad): copy this folder into the new session's scratchpad and replace it.
Keys are read from .env.local (never written here); the test login's password is passed as VP_PW.

kit/
- pw.mjs, login.mjs, keep.mjs, session-out.mjs: a browser (Playwright), a test login kept for an hour, signing out (scope local).
- pair.mjs, diff.mjs, look.mjs, compare.mjs, edit.mjs, serve.mjs: a page beside its design, at several widths.
- prod-fn.mjs <function...>: production's own body of a function and its md5, read only. Run from a worktree (CLI v2).
- prod-rows.mjs "<one plain SELECT>": a small read of production, read only.
- heavy.mjs <command>: at most two heavy jobs at once on one PC; refuses a type check of the whole repo (CI does it).
- machine.mjs, machine-log.mjs, until-back.sh: the database machine's memory, load and swap; a line every 30 s; waiting until it answers again.
- other-sessions.mjs: what the user said lately in other Claude sessions of the PC (to see who works on what).

land/
- land.mjs <migration.sql> --dry | LAND=yes ... --apply: a migration tried on production in one transaction that always rolls back, or put on it with its record.
- go.sh <pr> <branch> <migration.sql>: one PR landed; merges ONLY when the migration is on record. Run from the integration worktree standing on the PR's tip with main in it.
- md5.mjs, x-body.mjs: live function bodies against the suite's.
- after-slow.sh <commit> <outdir> name=path...: waits for the deployment, then opens production one page at a time at 1440 and 390 (prod-slow.mjs; POSTs are stopped).
- phone-slow.mjs: production as an iPhone.
- bill-try.mjs, min-try.mjs, product-try2.mjs, lib-try*.mjs, sold-try.mjs, sold-try2.mjs: the real tries on production (a ZZ TRY thing made, used, deleted).
- pulse.sh, busy.mjs, stuck.mjs, last.mjs: what each background agent is doing and for how long (they read the old session's agent records: the paths need the new session's id).
- resend.sql: the two ERP orders sent again on 27 Dec (done; kept as the pattern, with the user's yes each time).
