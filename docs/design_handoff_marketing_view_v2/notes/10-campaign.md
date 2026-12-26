# 10 · Campaign

**Pictures** 10a new · 10b its page
**Design** `Campaign.dc.html` · **Portal today** nothing; `mkt_projects.campaign_from / _until` is only the run period of a product project, another thing

Loo, 26 Dec: a promotion or a launch has its own ID, stands on its own or is attached to tasks, says what it is, on which products, for how long, with photos; "这个 Campaign 是要能够让 AI 认读到的".

## What it holds
| | |
|---|---|
| Whose · what kind | a company · Promotion, Launch, Fair, Festive or Branding |
| Theme | one line |
| Products | one product, a whole kind (*All mattresses*), or everything of the company; any other by name |
| Offers, any number | Discount · Gift · Voucher (value in RM, how many, how many items an order needs) · Other |
| Photo | pictures, a film, files; pasted, dropped or from the Library; a large photo can be commented on |
| Period | first and last day, chosen on the month beside it |
| Tasks | those made for it. One **opens in place, right under its line**, so the whole series is read by scrolling. *Create* opens New Task already linked, due the working day before it starts |

- The new one opens in a window; afterwards it is a page and **every change is kept at once**.
- **It is attached by right click** on a task, on minutes or on a day of the Calendar. It is a small pink capsule there, and a small sign in lists.
- It is in the Work List and a bar in the Calendar, in its company's colour. *Ended* by itself after its last day.

## What AI reads (✨ in the page's head)
The same fields in plain words, one fact a line, with a *Copy* button; what is empty is said to be empty. **Not one large text field**: every fact stays a field of its own. The Venture AI connector gets the same as a read-only tool: campaigns of a company or of some days, and one by its ID.

## Data (new)
`mkt_campaigns` (`code CMP-<CO>-YYMM-NNN`, `subsidiary_id`, `kind`, `name`, `theme`, `products jsonb`, `offers jsonb`, `starts_on`, `ends_on`, who and when), `mkt_campaign_files`, and `mkt_campaign_links` to tasks and minutes. An offer keeps a number of its own, so a comment on it stays with it. Products point at the POS model's ID, with the name as it was then.

**It never changes a price.** Vouchers and gifts that work at the till are made in the POS. Here is what was planned.

## Done when
- One campaign linked to three tasks shows on all three, and in the Calendar on every one of its days.
- An AI asked "what is Carres's CNY offer, and until when" answers from the connector alone.
