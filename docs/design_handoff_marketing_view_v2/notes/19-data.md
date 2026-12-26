# 19 · The data

Read from production on 26 December 2026. **Look again before each migration.**

## What is there
41 `mkt_*` tables, all function-only (RLS on, no policy, no grants), read and written through SECURITY DEFINER functions that ask the matrix (`marketing.view / create / edit / manage`). In them: 6 open tasks and 4 deleted, 3 workflows, 1 minutes template, 8 companies, 0 minutes, 0 files, 0 products, 0 bills. The engine (`mkt_advance`, `mkt_stages_engine_v2`, the levels of approval, notices, log) works and is tested. **Rebuild the pages, keep the engine.**

## Tables that change
| Table | Change | Note |
|---|---|---|
| `mkt_stages` | `started_at`; *Pending* = `accepted` and not started. The trigger `mkt_stages_engine_v2` stops accepting by itself. The status list stays | 02, 06 |
| `mkt_subtasks` | the field it is for, that field's kind and table; its own code; accepted and started | 06 |
| `mkt_minutes` | `project_id` may be empty; `code`, `held_on`, `written_by`, `people` | 09 |
| `mkt_lib_folders` | `name`, `parent_id`, `color`; `type_id` may be empty | 14 |
| `mkt_lib_files` | `reads jsonb`, `url`, a preview | 14 |
| `mkt_subsidiaries` | background, vision, mission, brand book (in `profile`); `dot` = the colour | 14 |
| `mkt_bills` | `sold_id`; `project_id` may be empty; one live bill for a line and a month | 17 |
| `mkt_spaces` | `room` in the new shape; `buddy.lang` | 03, 04 |
| `payment_requests` | `mkt_project_id` or `mkt_campaign_id` | 12 |

## New tables
| Table | Holds | Note |
|---|---|---|
| `mkt_threads`, `mkt_thread_says`, `mkt_thread_reads` | comments | 07 |
| `mkt_campaigns`, `mkt_campaign_files`, `mkt_campaign_links` | campaigns; links to tasks and minutes | 10 |
| `mkt_minutes_links` | minutes to tasks | 09 |
| `mkt_sold` | what a company buys: product, price by month, recurring or one-time | 17 |
| `mkt_product_stories`, `mkt_product_series` | stories, specs, series | 15 |
| `mkt_home_models`, `mkt_home_likes` | own 3D models, a heart on a home | 03 |

Names are proposals. Each one: function-only, `audit_register`, its checks, and a PGlite fixture in `tests/member-sql/`, as the tables beside it.

## Rules that must not break
- **A changed function starts from production's body** (`md5(prosrc)`), never from the last file in `supabase/migrations`.
- A refusal because somebody else was faster is `PT409`, never `40001`.
- Days are the office's, on both floors. Due days: `mkt_stage_dates`, `mkt_shift_work_days` (Monday to Friday, holidays not counted out). Tracking alone takes off holidays: `att_holidays`, those for Selangor (`mkt_holiday_ok`).
- A new `.rpc()` goes into `INVOKER_READS` or `DEFINER_RPCS`; every Server Action asks `requireActionOn`; a new page is in `PAGE_TABS`, and the database's copy is seeded again.
- Money is `numeric`; account numbers go through `lib/private-fields.ts`.

## Addresses and permissions
Keep the addresses that notices, mails and PIC links point at.

| Page | Address | Tab today |
|---|---|---|
| My Space, Home | `/marketing`, `/marketing?home=…` | `mkt.overview` |
| Work List · a task | `/marketing/projects` · `/marketing/projects/[id]` | `mkt.projects` |
| Minutes · a campaign | `/marketing/meeting-minutes/[id]` · `/marketing/campaigns/[id]` (new) | `mkt.projects` |
| Calendar | `/marketing/calendar` | `mkt.calendar` |
| Claim | `/claims`, in this view's look | `/claims`' own |
| Performance | `/marketing/performance`, with `/ads`, `/products`, `/social` | `mkt.projects`; ads and Analysis are the managers' (note 20, question 6) |
| Library · Product | `/marketing/library` · `/marketing/product` (new) | `mkt.projects` |
| Tracking · Builder · Billing | `/marketing/tracking` · `/workflows`, `/products`, `/minutes` as one tab · `/billing` | `mkt.tracking` |

`/marketing/tasks`, `/marketing/meeting-minutes` and `/marketing/team` lead to the Work List or Tracking.

## Files
R2, bucket `marketing`, each with its row in `file_objects` first (`portal-wide/storage.md`). New folders in it: `campaign/`, `space/<uuid>/`, `product/`.

## AI
The Venture connector reads these pages through `src/lib/mcp/toolkit/marketing.ts` and runs five of Marketing's actions (`src/lib/mcp/changes/marketing.ts`). When a page changes, its tool changes in the same PR. New readers worth having: a campaign, a product's card, what a file says (`reads`), a page's comments.
