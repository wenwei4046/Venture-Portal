# 08 · New Task, and Builder › Workflow

**Pictures** 08a one-time · 08b recurring · 08c from a workflow · 08d the workflows · 08e one of them · 18m, 18o phone
**Design** `NewTask.dc.html`, `FlowEditor.dc.html`, `WorkflowBuilder.dc.html` · **Portal today** `/marketing/new` (`components/mkt/newproject`), `/marketing/workflows`

## New Task: one window
Name · company · **One-time / Recurring** · the work · due day · *Create*.

- **The work** is written on the spot under *New workflow*: a line a stage, Enter for the next, a pasted list becomes one stage a line, drag a number to change the order. Each line has who, days, who approves, and a paper clip for what has to be handed in. These stages **belong to this task alone**.
- Or pick a **saved workflow** from the tiles; pointing at one shows its stages. Changing them here never changes the saved one.
- **Due day**: the stages are counted **back** from it in working days. Until somebody chooses a day it is the earliest one the work can be done by; for a campaign, the working day before it begins. Not drawn: a day that is too early. Let it through, with the stages' days before today in red.
- **Recurring**: every working day · week · 2 weeks · month, on the day it is first due.
- What was typed stays until the task is made. The new one stands on top of the Work List with its ID.
- **From Billing** (note 17) the window opens with a product: one task for each workflow in it, each with its own person and day.
- **From minutes, a campaign or a day in the Calendar** it opens already linked.

## Builder: one tab, three parts
Workflow · Product · Minutes. Each opens on its cards; **+** makes a new one; a card opens the editor.

**A workflow**: stages at the left, at the right **what each person will see**, and everything can be changed there. *Stage* or *Full page*, and whose eyes: the one who does it, or the one who approves. The buttons in the preview work.
- A stage: name, who, days, who approves (several, in order), what it asks for (note 06).
- **A draft until Save.** Only a saved one is offered in New Task. Two never share a name. Icon, *Duplicate*, *Delete* behind the dots.

## Data
- `mkt_task_create`, `mkt_task_from_template`, `mkt_workflow_save`, `_publish`, `_picker` as they are; *Save* saves and publishes in one step.
- What a stage asks for lives in the template's `canvas`, by the stage's `sid`: one section a stage here. Lines written like a document (headings, lists, callouts, 20 December) stay in the templates that have them and are still drawn on the task; the new editor offers the nine kinds.
- Not in the design, still in the tables: categories, SLA promise, the free canvas, overdue and finish rules, the PIC's part in a stage, assigning later or to the previous person. **Keep the columns and what the engine does with them**, show them only when Loo asks (note 20).
- The nine sample workflows (`sample-data/workflows.json`) are a good start. Loo decides which go in, and who does what.

## Done when
- A task for three people can be made in under a minute, with the keyboard alone.
- A saved workflow that is changed later leaves the tasks already running as they are.
