# 13 · Performance: Overview, Ads, Products, Social Media

**Pictures** 13a overview · 13b ads overview · 13c table · 13d cards · 13e one ad · 13f, 13g products · 13h, 13i social · 18h, 18i phone
**Design** `OverviewPerformance`, `AdsPerformance`, `ProductPerformance`, `SocialPerformance` (`perf.css`, `ads.css`) · **Portal today** `/marketing/performance` (posts and ads from Meta), `/marketing/analysis` (the Sales & Marketing Report)

Loo: Ads "**maintain 原本的**" (Lead Gen OS); Products: what sells, which component, Chinese or Malay, the buyers' age; Social Media: posts, views, engagement; and an **Overview** over all of it, with visit rate, conversion and AOV.

## Shared by all four
- **Any days**: two months to choose from, the common runs at the left (*Today* to *Last 90 days*). The days chosen go along to the next page.
- Held against the same number of days before; a month against the same days of the month before.
- Bars: one a day up to 31 days, one a week up to two months, else one a month.
- A brand (or outlet) in the bar; clicking a figure draws it over time.
- A card with *Sample figures* on it is made up.

## Overview
The path from money to sales, each figure with its change and its target: **Sales · AOV · Ad spend · ROAS · Inquiries · CPL · Visits · Visit rate · Orders · Conversion**.

| Figure | Is |
|---|---|
| AOV | sales ÷ orders |
| ROAS | sales ÷ ad spend |
| CPL | spend for inquiries ÷ inquiries, **SST included** |
| Visit rate · Conversion | visits ÷ inquiries · orders ÷ visits |
| Per visit · Per order (CPA) · Ad cost | spend ÷ visits · spend ÷ orders · spend ÷ sales |

- **Under 80% of a target is poor** (`achievementStatus` in Lead Gen OS). Ad spend is judged by its distance from pace; more is not better.
- A target counts by the day; a month that is chosen is held against all of its target.
- Under it: the cheapest ads, what sells, the most viewed posts, each leading to its page with the same days; then *Outlets* and *Salespeople* as tables. An order without an amount is counted and said (*6 orders without an amount*).

## Ads: as in Lead Gen OS
Its `AGENTS.md` (repo `inhousemarketinghub/funnel-dashboard`) is the rule book, and wins over the prototype. Overview by outlet (each step against its target, week by week) · table (Campaigns, Ad sets, Ads; columns, filters, breakdown, compare) · cards. A window beside an ad: what an inquiry cost by week, on / off, budget.
- **A budget is a request** that somebody approves; a switch or a name goes at once.
- *Counts as*: Lead Gen, Branding or Excluded; excluded money is in no total.

**Where it comes from: Loo decides** (note 20). Suggested: Lead Gen OS stays the only system that talks to Meta. It hands the portal its figures through a read-only feed, and changes go into **its** queue (`ads_changes`). Never a second path to Meta. Until then: the page, read-only, or a link to Lead Gen OS.

## Products
Best sellers · best component (a sofa's modules, drawn as the POS draws them) · top buyers (race against age, and what each group buys) · sales. One product opens at the right, with *Its spec and story*.
- **2990**: `report_erp_orders`, by the rules of Analysis: a sofa is one whatever its modules, a dining set is one, a free gift is not sold.
- **Carres**: Kelana Jaya's visit log, which the portal keeps already (`lead_visits`, read from its Google Sheet by `lib/report/sales-sheet.ts`), names the model but no quantity or price for each; buyers and sizes come from its POS, a month at a time. Say so on the page.
- Totals only. **Never a customer's name**; one product's buyers show from two orders on.
- This takes over `/marketing/analysis`; `/report` stays for those who have it.

## Social Media
Views, posts, reach, engagement, rate, followers; by week, kind and platform; the posts as list or cards. `performance-server.ts` already reads Facebook and Instagram; likes, comments, views and reach come by themselves once the token has `pages_read_user_content`, `read_insights` and `instagram_manage_insights`. Xiaohongshu and TikTok have no feed: an upload once a month is the honest start.

## Done when
- For one outlet and one month, Overview and Ads agree with Lead Gen OS to the sen, and Products with Analysis.
- A figure that cannot be known is `–` and says why; never 0.
