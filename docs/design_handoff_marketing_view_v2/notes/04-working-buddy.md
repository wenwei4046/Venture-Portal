# 04 · Working Buddy

**Pictures** 04a settings · in the corner on every page
**Design** `Buddy.dc.html`, `buddy.css` · **Portal today** `components/mkt/buddy`, `lib/marketing/buddy` (InHub's engine, lines and rules, unchanged, 24 Dec)

**Keep the engine, the lines, the rules and what is saved.** The portal has every setting already but one. New are the page in Settings and where the buddies stand.

## Settings › Working Buddy
It is the first tab of Settings now, no window of its own. A stage with the chosen ones and one switch for all · the twelve, up to three, their names typed right under them · then a line each: **Speaks** 中文 / English (**new**: `lang` in `BuddySet`, and English lines) · **Talks** Always / Big moments · **Looks after you** 1 hour / 30 min / Off · **Reminders** folded, *All* or *6 of 9* · **Birthday** · **How to play** folded, instead of the paragraph under it today.

The English lines are in the prototype, `words.en`. If they are not wanted, leave *Speaks* out.

## In the corner
- Bottom right on every page of Marketing's view, but **never in the way**: where the page is empty they stand whole; over a card or a button only their heads show; with a window open they are gone. On a phone they come out on My Space only.
- A page that scrolls ends a little higher while they are there, so its last line is never behind them.
- Quiet while a list, a comment or a window is open, and while somebody types.
- They bring the first **unread comment** (note 07) with a button that leads there: *有人留言！快去看！*
- In Home (note 03) they are in the house, not in the corner.

Snacks are the portal's: a finished stage brings one, by its kind of work, for a week (`snacks()` in `rules.ts`). The plate in the prototype is only a sample.

## Done when
No button on any page is behind them, at 1440, 1180 and 390 px.
