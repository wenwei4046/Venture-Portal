# 17 · Billing, and Builder › Product

**Pictures** 17a the month · 17b one company · 17c a line open · 17d the products · 17e one of them · 18n phone
**Design** `Billing.dc.html`, `billing.css`, `ProductBuilder.dc.html` · **Portal today** `/marketing/billing` (lines of product projects, confirmed by month), `/marketing/products`

Loo, 26 Dec: choose a company (Venture's own list, synchronised), sell it Marketing's products from the list, set the price, recurring or one-time.

## Builder › Product: what Marketing sells
A name, the **workflows in it and how many of each** (Reels video ×2, Social media poster ×4), a price, **One-time or Per month**. It belongs to no company and has no dates. One preview for the team and the client: who does what, and the price. A draft until Save. Right click: *Provide to a brand* → *Start* opens New Task with its workflows.

## Billing
- **All**: every company's month: *To submit · Submitted · Billed · Paid*, and *Submit all*.
- **One company**: the product list at the left, its bill at the right, *Recurring* and *One-time* apart. A click on a product puts it on the bill **at its list price**, and the line opens: what for, price, recurring or one-time, until when, or spread over how many months.
- **A price changed in a month counts from that month on**; what was billed stays as it was. A recurring line stops, it is not deleted.
- **Submit bill** hands the month to Finance. *Billed* and the invoice number come from Finance, *Paid* when it is paid. A submitted month can be taken back until Finance has it on an invoice.
- **Start the tasks** on a line opens New Task with the product's workflows, for that company (note 08).
- The companies are `mkt_subsidiaries`, the group's eight; none is added here. Outside clients (a gym that is a real client, for example) wait for Loo's word: the tables can bill them already.

## Data
| Today | Becomes |
|---|---|
| A bill needs a **project** (`mkt_bills.project_id`, `mkt_projects.bill_*`) | a bill needs a **sold line**; new `mkt_sold`: company, product and its version, name as sold, what for, recurring, first and last month, over how many months, prices by month |
| `mkt_bills` (project, month) | (sold line, month), same statuses and the same `invoice_id` |
| `mkt_bill_confirm`, `_withdraw`, `mkt_bill_import(_preview)` | the same, by line; **Finance's import does not change** |
| `mkt_products.groups`, `kind`, `price` | as they are. The design has one price; list price, cost and margin stay for the quotations |

- Whether a line is billed follows the invoice, never a word typed here.
- Money is `numeric`, worked out in the database. A one-time price over n months: the last month takes the rounding.
- Quotations (`mkt_quotes`) are not drawn (note 20).

## Done when
- A recurring line sold in December is on January's bill by itself, and stopping it in March takes nothing out of February.
- Finance imports a submitted month as today, and its number shows on the line.
