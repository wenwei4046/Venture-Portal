# 09 · Minutes, and Builder › Minutes

**Pictures** 09a new · 09b beside its task · 09c the templates · 09d one of them
**Design** `Minutes.dc.html`, `MinutesBuilder.dc.html` · **Portal today** `/marketing/meeting-minutes`, `/marketing/minutes`; every minutes hangs on one project

Minutes **stand on their own** with an ID (`MIN-2612-005`), and are linked to no task, one or many.

## Writing
- **+ › New Minutes**: pick a template, and optionally the task or campaign it is for. Left as it was, it is not kept.
- On top: name, date, who writes, who was there, the linked tasks. Then the template's sections.
- **Section kinds**: Text · Discussion (topic and notes) · Decisions · Action items (what, who, due) · Table (columns of text, number, person or date) · Date · Location · Photo · File · Signatures. Enter starts the next line, Backspace takes an empty one away.
- An action item becomes a task in one step, already linked, with its person and day.
- **Done** when everything that is required is filled in; otherwise it leads to what is missing. The writer signs with Done; the PIC signs on the link.
- Finished ones are read. *Edit* opens them again, and **what was signed or approved has to be signed or approved again**.
- **Side by side**: on wide screens one of the linked tasks stands beside the minutes and can be worked on there.

## Builder › Minutes
The sections in order at the left, the finished page at the right; what is written on the page is there each time new minutes start from it. For each section: its name, *Has to be filled in*, *Hidden from the PIC*. For the template: who is always there, who approves. A draft until Save.

## Data
- `mkt_minutes` has one `project_id`, `NOT NULL`. New: `mkt_minutes_links (minutes_id, project_id)`, `code` (the ID), `held_on`, `written_by`, `people`. A campaign is linked from its own side (note 10). `project_id` becomes empty for minutes that belong to nothing: read every function that assumes it (`mkt_minutes_fill`, `_send`, `_sign`, `mkt_pic_page`).
- `mkt_minutes_templates.fields` holds the sections; the kinds above map onto the kinds there, *Table* and *Person* cells included. `mkt_minutes_versions` and `rev` stay as they are: they already guard two people writing at once.
- The **intake** use (minutes a product project starts with, answered by the PIC) stays in the engine. It is not in the design.
- `sample-data/minutes-templates.json`: five to start with.

## Done when
- One minutes linked to two tasks shows on both, and unlinking it on one leaves the other.
- Two people typing in the same minutes lose nothing.
