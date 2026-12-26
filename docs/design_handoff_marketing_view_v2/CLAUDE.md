# Claude Code: how to build this handoff

1. Copy this folder to `docs/design_handoff_marketing_view_v2/` on a branch of its own, before anything else.
2. Read the repo's `CLAUDE.md`, `docs/DESIGN.md`, `.claude/rules/marketing/marketing-view.md`, `marketing-app.md` and `.claude/rules/portal-wide/permissions.md`. Then this folder's `README.md`, `notes/19-data.md`, `notes/20-questions.md`, `notes/21-in-his-words.md`.
3. Before the first PR, ask Loo the questions of note 20 in one message, in Chinese, each with its suggested answer. What he does not answer goes by the suggestion.
4. One PR at a time, in README's build order. For each: read its note, look at its pictures, open its file in `design/` and read its class. **The class is the spec.** The files are long because of their samples: search for `class Component`; the comments above each method say why. Where a note and the class differ, the note wins (it knows the portal); where either breaks a rule of the repo, the repo wins, except for the older decisions note 20 names. Say so in the PR.
5. Rebuild in the repo's own way: React server components, Server Actions, CSS modules under `components/mkt/`, tokens in `globals.css` under `.mkt-shell`. Never ship `support.js`, a `.dc.html`, or a constant with sample data.
6. **Reuse the database functions that exist** (note 19 names them). A new table is function-only, as every `mkt_*` table: RLS on, no policy, no grants, `audit_register`, the permission rows and their TypeScript twins, a PGlite check in `tests/member-sql/`.
7. After each page, take a picture of it at 1440×900 and at 390×844 and hold it against `screenshots/`. Fix every difference in spacing, size, colour and word before the PR.
8. A migration goes to production only after a dry run and Loo's yes. Nothing here allows a write to Meta, to Lead Gen OS, to the POS or to the ERP.
9. When a page is replaced, take the old one's code out in the same PR, keep its tables, and write the decision into `.claude/rules/marketing/marketing-view.md` with its date, saying which older decision it replaces (note 20 lists them). Update `docs/DESIGN.md` in place.
10. Tell Loo in Chinese, short, with the conclusion first: what he can try, where to click, what is not in yet.
