# 07 · Comments and the bell

**Pictures** 07a on a photo · 07b right click · 07c all of a page · 01b the bell
**Design** `Talk.dc.html`, `talk.css`; the data and the bell in `Main` · **Portal today** no comments; notices are `mkt_notices()`

Loo, 26 Dec: in a task or a campaign, "我要能够 like right click 然后给 comment".

## Writing one
- **Right click on any part**, or hold a finger on it: *Comment* is the first line. A stage, a field, an answer, a photo, a campaign's offer or date, a section of minutes, or a card in a list (then it is about the whole of it).
- **On a photo the mark stands exactly where it was clicked** (`x`, `y` from 0 to 1 of the photo as it was shot, not of the cropped tile). The window shows the photo large, with the spot.
- Words that were selected are kept as a quote. `@` and a letter offers people.
- The window stands beside the mark and never covers it. What is typed and not sent waits with its part. On a phone: a sheet.

## Afterwards
- The writer's face stays on the part as the mark; several give a number. Reply · Done (it goes from the page, and can be reopened from the list of all) · Delete (one's own).
- The bubble in the page's head lists every conversation of the page, open ones first, and takes a comment on the whole page. In lists a small blue bubble shows how many are open.
- A mark whose part is gone is listed under the whole page; it is never lost.

## The bell
Comments first, then the rest: sent for approval, sent back with the reason, approved, handed to you, delivered, a claim that waits. Unread is a blue dot; a line leads to the very place it is about; *Mark all read*. The working buddies carry the newest unread comment (note 04).

## Data (new)
| | |
|---|---|
| `mkt_threads` | `id`, `kind` (task, campaign, minutes), `doc_id`, `part` (text key of the part), `part_name`, `x`, `y`, `quote`, `created_by`, `created_at`, `done_at`, `done_by` |
| `mkt_thread_says` | `id`, `thread_id`, `by`, `body`, `mentions uuid[]`, `at`, `deleted_at` |
| Unread | per person and thread, like `mkt_chat_reads` |

- **The part's key must outlive an edit**: a stage by its index, a field by its index in the stage's spec plus its name, an offer by its own number, a section by its key. Never by its place on the screen.
- Whoever may open the page may read and write there. Those named with `@`, the page's current person and everybody already in the conversation get one line in `app_notifications`, sent the way `mkt_notify` does it.
- `sample-data/comments.json` has four in the prototype's shape.

## Done when
- A comment on a photo stands on the same spot at 1440 px, at 390 px and in the large view.
- The writer never gets a notice of his own words.
