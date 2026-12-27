# Marketing View v2, round 2 — state, 28 Dec 2026, 02:15 KL

The integrator works alone, inline (no agents). The user (00:46): "may skip all the ci" — land after the local checks, read CI after.

## Live on production (nine landings this night; CI green on main for each)
| Part | PR | On main | Migration |
|---|---|---|---|
| Library | #1382 | e7bdd0a47 | – |
| Campaign | #1383 | a088941dd | 20261227235000 |
| Tracking, late, who has left | #1384 | 2ba40dd74 | 20261227200100, 20261227200200 |
| Performance for everybody | #1375 | 132bf918d | 20261227203000 |
| Names, no login, companies | #1385 | f518318ba | 20261227234500 |
| Billing | #1387 | 9dbb96791 | 20261227234000 |
| A manager works for a colleague | #1386 | f57ec6b64 | 20261228001000 |
| A page opens while something is saved | #1390 | 23485ead9 | – |
| Nothing fetched that nobody looks at | #1389 | 387ccb774 | – |
(Sold and Claim were live before; #1396 put a version number of IR's right in DESIGN.md.)

## Ready to land, each waiting for the user's own yes in the conversation
Main (387ccb774 / the #1396 squash) is merged into each; every check green; the three migrations go on together in either order (PGlite).
1. **Minutes #1377**, `mv3-minutes` @ 154c55eed, mig 20261227220000. Needs yes: drops five empty columns of mkt_minutes and seven functions of the PIC's link. Just before applying: count that the five are still empty.
2. **Chat #1381**, `mv3-chat` @ dfd93ac15, mig 20261227210500. Needs yes: drops ten columns of mkt_spaces (the old My Space: one old board, two old pet set-ups, three cover numbers).
3. **Product → POS #1380**, `mv3-product` @ 7b41371cc, mig 20261227223000. Needs yes: three row policies on file_objects, and the PUBLIC bucket `product-stories`. The second look's three faults of the portal and three of the POS's half (0240, applied nowhere) are fixed with red checks first.
Land one, merge main into the next (DESIGN.md, marketing-db.mjs, package.json, shell.ts will conflict), run its suites, apply, merge.

## Left
- **B2** attachments and `#` in the chat and comments: BUILT, on top of Chat — `mv3-attach`, branch feat/marketing-v3-attach @ 12782131f, mig 20261228014500_marketing_chat_things.sql, DESIGN v4.367. No column, table or policy, so no yes of its own; it lands after Chat (merge main, open its PR then). Checked: its suite 31, eight neighbours' suites, 3,300 page and lib tests, types, lint, looked at in a browser with sample data (computer, low window, phone, a comment).
- The POS's half (0240) and the switch: only with his word, and another session works in that repository.
- After round 2: his full-stack test (template → task → ongoing → done) in the desktop app.
