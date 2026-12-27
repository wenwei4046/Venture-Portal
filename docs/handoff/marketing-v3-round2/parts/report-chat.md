# Report: chat, B1 (PR #1381)

## 1. Where it stands
Branch `feat/marketing-v3-chat`, last commit `1af90d8f5`, pushed. CI on it: all green (build, worker, Unit 1-2, SQL 1-6). origin/main was still `c37b789d2`. Not merged, migration not applied.

## 2. Per step
- **Red guard (`one-app.test.ts`): fixed in the code.** `src/app/(portal)/layout.tsx` reads the phone in the line the guard looks for again; the guard is untouched. `next-action` still reaches `wrote`.
- **Finding 3: built.** Where the corner has something to press, a `call` is shown as a white card: the writer's still picture, who, the first words, *Open*.
  - Where: the first empty place on the right edge under the bar; else the menu's blank above *Settings*; else the bell alone.
  - It goes when something comes to lie under it or a list or window opens, and comes again later. It counts among the three in ten minutes.
  - Code: new `buddy/apart.ts`; `nook` and `empty` in `corner.ts`; `bring()` in `engine.ts`; one line in `BuddyHost.tsx`; `data-mkt-menu` in `MktMenu.tsx`; `buddy.css`. `useAgain.ts`, `talk/store.ts`, `MktShell.tsx` untouched by this commit.
  - Tests: `apart.test.ts` (new), `corner.test.ts`, `engine.test.ts`. Those of `b38b8df55` were not run against the old code.
  - Docs: rules entry V3 - TAGS, DESIGN.md > Working Buddy.
- **Looked at, sample data, 3D on:**
  - Work List cards at 1440, 1180, 1000: the card stands in the menu.
  - Right edge at 1440 and 1180: seen only with a button I put at the corner myself.
  - It stayed after a scroll, went when + opened, came back.
  - 390: no card, by design.
  - These looks were at `b38b8df55`. Since then the card got its ×: that was looked at as a still picture of the card alone, not in the page.
  - *Open* closed the card, but the task page did not open in the sample. Where it leads is covered by unit tests only.
  - The Calendar was not looked at.
- Findings 1, 2, 4, 5, 6 of the first review: the builder's before me; the second look found that they hold.

### The second look's five new findings (commit `1af90d8f5`), all fixed, each with a test that was red before
- **New 2, load** (`shell/pulse.ts`): a channel dropping and rejoining every 10 s for 10 minutes made one reader ask 29 times in the test. Now, for the bell's pace: at most 4 when the database refuses, 1 when it owes an answer, 5 when it answers.
  - Back after a real silence, whoever asked long ago still asks at once.
  - Whoever asked recently asks no sooner than its pace for "not heard". For the bell that is two minutes, so after a short drop a new line can show up to two minutes late (before: within 20 s). My choice.
  - A first join while an answer is still owed is remembered and asked for afterwards, not lost.
- **New 1** (`home/unsent.ts`, new; `useTalk.ts`): a message that did not go through is kept with its id in `sessionStorage`, per person and per tab. It is there after another page, a reload or a refusal that came once one had left, with *Send again* and ×. Its text therefore stays in that tab until it is sent, discarded or the tab is closed, as typed comments do already.
- **New 3** (`engine.ts`): words said while the tab was hidden are not told; the buddy comes again.
- **New 4** (`corner.ts`): the card looks every 10 px instead of 22. Something under 10 px wide in a tall part could still be missed.
- **New 5** (`apart.ts`, `buddy.css`): a small ×, no words. It counts as read by the buddy; the line stays unread in the bell.

## 3. Migration `20261227210500_marketing_buddies_bring_tags.sql` (not changed by me; apply before the merge)
### Dropped or deleted for good: needs the user's yes
- **Ten columns of `mkt_spaces`**: `layout, theme, cover, cover_path, status, notes, photo_path, tiles_known, pet, pet_path`. Production, read today, 3 rows:
  - `layout`, `theme`, `cover`, `tiles_known`, `pet` are set in all 3, but partly with empty values:
    - `layout` and `tiles_known` hold something in one row: an old board of 9 tiles, 11 known tiles. Empty lists in the other two.
    - `pet` holds something in two rows: colour, name, species, onboarded.
    - `cover` is a number in all 3. `theme` has no keys in any.
  - `cover_path`, `status`, `notes`, `photo_path`, `pet_path`: none.
  - The migration's header says "no animal of one's own". That is only true of uploaded pet pictures (`pet_path`); the two pet setups above do go.
- **Rows of `file_objects`** named by `cover_path`, `photo_path`, `pet_path`: none exist today. `avatar_path` (one picture) and its file stay.
- **Functions**: `mkt_space_save(jsonb)`, `mkt_space_of(uuid)`, `mkt_pet_care(text)`. `mkt_chat_send(text,text,uuid)` is dropped and replaced by one with a fourth, optional parameter; old calls are still answered.
- **Trigger**: `DROP TRIGGER IF EXISTS mkt_chat_ping`, its own, for a second run. No existing trigger is lost.

### Changed
- Swapped: `mkt_notify, mkt_subtask_tell, mkt_subtask_nudge, mkt_task_create, mkt_chat_read, mkt_talk_tell, mkt_talk_whole, mkt_talk_cut, mkt_talk_counts, mkt_lib_unfiled`.
- Written again: `mkt_chat_send`, `mkt_space`.
- New: `mkt_waits_for`, `mkt_buddy_calls`, `mkt_chat_ping` with its trigger on `mkt_chat`; unique index `mkt_chat_once`; columns `mkt_thread_says.deleted_by`, `deleted_name`.
- Row-level policies: none.
- Who may do what: a manager (Marketing - Manage) may delete anybody's comment (his 4); whoever deleted it alone puts it back.

### To check before applying
All 12 live bodies matched the md5s in the migration's head today. A raw `md5(prosrc)` of `mkt_lib_unfiled` gives `78ce9d6b...` only because the live body holds CRs; without them it is `aeece775...`, and the statement to swap is there exactly once.

## 4. Decisions
Mine, or the builder's before me:
- The menu's blank is the builder's own proposal, not the user's decision.
- For this card, whatever shows a pointer cursor is something to press, so it never covers a Work List row. At the corner the buddies still come up over those rows to speak, as before.
- No card under 700 px.

For the user: a yes to the deletions above (one saved board, two pets' names among them); whether the place in the menu is fine.

## 5. Tests
After `1af90d8f5`: Vitest 460 passed in 32 files (buddy, home, shell with `asks.test.tsx`, talk, mkt-app, layout, five guards); tags suite 122; ESLint clean; `part.mjs` shows only jest-dom's missing types in `TeamChat.test.tsx`, and CI's build check passed. Not run again: the other SQL suites here (no SQL changed). The numbers below are from `b38b8df55`.
- Vitest: 363 passed (buddy, home, shell, talk, layout, PortalFrame). Guards with `lib/marketing`, `frame`, `mcp`, permissions: 1,866 passed, 1 skipped.
- SQL suites, all passed: tags 122, comments 111, chat 43, chat-review 64, sold-lines 341, home 141, tasks 188, subtasks 72, library-folders 252, minutes-v3 240, pet 16, new-task 159, accept-start 128, product-stories 243, my-space 96.
- ESLint and `part.mjs` clean on the changed files.
- Not run here: the other SQL suites that touch these functions (CI's six SQL jobs passed).

## 6. Left
- The user's yes; the migration; the merge.
- "speed" changes `BuddyHost.tsx` too: whoever lands second merges.
- B2 not started. Dev server and browsers closed, sample pages deleted.
