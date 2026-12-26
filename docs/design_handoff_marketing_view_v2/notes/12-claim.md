# 12 · Claim

**Pictures** 12a the page · 12b submit a claim · 12c submit a payment · 12d one to approve · 18g phone
**Design** `Claim.dc.html`, `claim.css` · **Portal today** `/claims`, and Marketing's Claim & approve: **the same requests, the same approvals, a new face**

Loo, 26 Dec: two things. *Submit claim*: it comes to my own account. *Submit payment*: Finance pays somebody else. Both need the invoice; both can be attached to a task, a campaign, or to nothing.

## The page
- Two large buttons: **Submit claim** (green, *Paid to me*) and **Submit payment** (blue, *Paid to others*).
- **By month**. *To approve* comes first for whoever says yes, then *With Finance*, then *Paid*; what is still open stays in sight until it is paid, also from the month before. A small chart: what the month's money was for (the campaigns).
- A line: who, what for, date, task or campaign, RM. It opens beside the list, with the invoice large: *Approve* or *Send back* (reason).

## Submitting
| | Claim | Payment |
|---|---|---|
| RM, what for | ✓, several lines | ✓ |
| Pay to | the salary account HR holds, not editable | supplier, bank, account no.; those paid before are offered |
| Invoice or receipt | required | required |
| Attach to | Task · Campaign · None (chosen, not left open) | the same |

- The button is grey until everything is there; pointing at it says what is missing, pressing it goes there.
- It warns, and still lets through: **the same amount to the same payee** already on its way or paid, and **an account that is not the one this payee had**.
- Closed before it is sent, it waits as a draft.
- A manager's own claim goes straight to Finance: nobody approves their own.

## Data
`payment_requests`, `_items`, `_files`, `_shares` with their status (`pending_approval` → `with_finance` → `in_pv` → `paid`, or `rejected`) and all their functions stay. New: `mkt_project_id` and `mkt_campaign_id` on the request (or one link table), never both.

- **Sharing the cost** between departments and companies exists today and is not drawn: keep it, folded under *More* in both windows. Finance needs it.
- Account numbers are private columns: read them through `lib/private-fields.ts` only. Those paid before come from the person's own requests, and Finance sees all.
- `/claims` serves everybody in the portal. Give Marketing's view this face first, over the same data; Finance's pages do not change.

## Done when
- One claim and one payment go from here to a voucher in Finance and come back as *Paid*, on the same request numbers.
