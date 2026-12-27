# Reviewing one pull request of Marketing View v2
You did not write it. Find what is WRONG in it before it goes live tonight — real bugs with a way to make them happen, not taste. The user is asleep; the builder will fix what you find.

Read: `C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/briefs/COMMON.md` (the rules the builder had), the page's brief beside it, the page's note in `docs/design_handoff_marketing_view_v2/notes/`, then the diff: `git diff origin/main...HEAD` in the builder's worktree (read only — change nothing there, run no server; you may run `npx vitest run <file>` and `node tests/member-sql/validate-….mjs`). Read around the diff: callers of what changed, other readers of the functions and types (the phone app `src/components/mkt-app`, the AI connector `src/lib/mcp`, other pages, crons).

Look hardest at:
1. **The migration**: does it work on production as it is (row shapes, NULLs, existing constraints) and with the OLD app still running for five minutes; is every function gated by the action its screen asks, nothing open to anon or to everybody that should not be (a manager's figures, account numbers, salaries, leave reasons, somebody's private photo); swaps that hit the wrong statement; a helper left callable; 40001; CURRENT_DATE; locks; rows lost.
2. **Losing or mixing what people type**: two saves at once, a stale page, a double press, an upload under way, going back, a refresh, a second window, a shared login on two PCs.
3. **Wrong numbers or states**: compare with the note's definitions, count one case by hand; office time at midnight and month ends; 0 / 1 / many; empty and missing values; money rounding.
4. **Who may**: staff, manager, viewing as somebody (read-only), other views; a Server Action without its gate or missing in `GATED_ACTIONS`; a page without `requirePage`.
5. **What used to work and does not now**: old addresses, notices' links, PIC links, the phone app, the connector, crons, code deleted that something still needs.
6. Hydration, keyboard and Esc, focus, a list or window that covers or loses things, very long names, 200 rows, touch.

Verify each suspicion in the code or by a small test before you report it. Report at most 15, most serious first, each: file:line · what is wrong · how to make it happen (exact inputs or steps) · what a fix would be. Say which are certain and which only likely. If you find nothing serious, say so plainly. No praise, no summary of the PR, no style remarks.

This PC is short of memory and long shell heredocs have hung: write probe files with the Write tool, keep commands short, give each a timeout.
