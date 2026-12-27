# PAUSE NOW (27 Dec, 19:02 KL) — the user moves to another PC; this PC's sessions end

Within THREE minutes, in this order:
1. Stop what runs: dev servers, browsers, test runs, waits. Nothing of yours touches production again.
2. Commit everything in your worktree(s) as it is ("WIP: paused, …"), never AGENTS.md, .env.local or a key; push your branch (create it on GitHub if it has no upstream). A second repo (the POS's) likewise: its branch pushed, nothing merged.
3. Write `C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/handoff/<your part>.md` (with the Write tool), for a builder on another PC who knows nothing of your session:
   - part, repo, branch, PR number (or none), last commit, migration file(s) and whether applied to production (none are, unless I said so)
   - what is DONE and holds (tests that prove it)
   - what is LEFT, as exact next steps in order (file names, function names); for a review under way: each finding and whether it is fixed, half fixed or untouched
   - what you learned that is not in the code or the brief: traps, production facts with the time you read them, decisions I gave you
   - anything of yours left outside git (scratch files worth keeping: copy their content into the note if short)
4. Answer me in ONE line: pushed <branch> at <commit>, note written. Then stop. Start nothing new.
