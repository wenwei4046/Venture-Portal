import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { officeToday } from '@/lib/office-time'
import { createClient } from '@/lib/supabase/server'
import { bookFromRow, type Book } from './bill-book'
import { taskBillFromRow, type TaskBill } from './bill-ties'
import { clientBillFromRow, type ClientBill } from './billing'
import { boardFromRow, type MktBoard } from './board'
import { calendarFromRow, NO_CALENDAR, type CalendarRead } from './cal-days'
import { campaignFromDoc, campaignsFromRow, campKitFromRow, type CampDoc, type CampKit, type CampRow } from './campaigns'
import { chatListFromRow, chatThreadFromRow, LOBBY, type ChatList, type ChatThread } from './chat'
import { adsPageFromRow, type AdsPage } from './ads'
import { draftsFromRow, type DraftRow } from './drafts'
import { keyDatesFromRow, type MktKeyDate } from './key-dates'
import { reviewLogFromRow, type ChatReviewLog } from './chat-review'
import { pageFromRow, taskFilesFromRow, treeFromRow, type LibAsk, type LibPage, type LibTree, type TaskFile } from './library'
import { mktNoticesFromRow, type MktNotice } from './shell'
import { editsFromRow, type Edit } from './minutes-changes'
import { minutesFromDoc, picksFromRow, type MinDoc, type MinPick } from './minutes-doc'
import { formsFromRow, type Form } from './minutes-form'
import { talkFromRow, type TalkDoc } from './talk'
import { contentsFromRow, type ContentBook, taskContentsFromRow, type TaskContent } from './contents'
import { ideasFromRow, type IdeaBank } from './ideas'
import { doneFromRow, type DoneRow } from './task-table'
import { minutesListFromRow, type MinutesList } from './minutes-list'
import { optionListsFromRow, type OptionLists } from './options'
import { packFlowsFromRow, packsFromRow, type Pack, type PackFlow } from './packs'
import { productBookFromRow, type ProductBook } from './products'
import { quoteBookFromRow, type QuoteBook } from './quotes'
import { productProjectFromRow, type ProductProjectPage } from './project'
import { replaceCountsFromRow, replacePlacesFromRow, type ReplaceCount, type ReplacePlaces } from './replace'
import { buddyFromRow, type BuddyData } from './buddy/data'
import { homesOf, type Homes } from './home/room'
import { lobbyFromRow, spaceFromRow, trophiesFromRow, type LobbyMate, type Space, type TrophyStats } from './space'
import { spaceWorkFromRow, type SpaceWork } from './space-tasks'
import { subFeedFromRow, type SubFeedEvent } from './subsidiary'
import { productFromRow, shopFromRow, type ProductDoc, type Shop } from './stories'
import { runsAsked, trackingFromRow, trackRuns, type Tracking, type TrackRuns } from './tracking'
import { taskFromRow, type MktTaskPage } from './task'
import { flowsFromRow, type Flow } from './flows'
import { workflowBookFromRow, type WfBook } from './workflows'

// Marketing's reads on the page's own session (the DEFINER functions of mig 20261023214100 ask Marketing · View
// themselves). A refusal throws — the page's error boundary answers it.

const client = async () => (await createClient()) as unknown as SupabaseClient

/** The board: open projects and those of the last 60 days — and, given a window, those with a stage due in it. */
export async function readBoard(range?: { from: string; to: string }): Promise<MktBoard> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_board', range ? { p_from: range.from, p_to: range.to } : {})
  if (error) throw new Error(error.message)
  return boardFromRow(data)
}

/** What the board does not say of one person's work (mig 20261227020000): their hand in each task, what they still have to fill
 * in, the last nudges — one's own, or, for a manager, `staff`'s; null: nobody on the team. `from`: since when finished ones count. */
export async function readSpaceWork(staff: string | null = null, from: string | null = null): Promise<SpaceWork | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_space_work', { p_staff: staff, p_from: from })
  if (error) throw new Error(error.message)
  return spaceWorkFromRow(data)
}

/** The viewer's own Marketing notices, newest first. */
export async function readNotices(limit = 30): Promise<MktNotice[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_notices', { p_limit: limit })
  if (error) throw new Error(error.message)
  return mktNoticesFromRow(data)
}

/** The Workflow Builder's categories, groups and templates with their drafts (migs 20261023235500, 20261113200000) — Marketing · Manage. */
export async function readWorkflows(): Promise<WfBook> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_workflows')
  if (error) throw new Error(error.message)
  return workflowBookFromRow(data)
}

/** The same, as Builder › Workflow draws them (2026-12-27): one name each, its draft, whether it is what was last saved. */
export async function readFlows(): Promise<Flow[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_workflows')
  if (error) throw new Error(error.message)
  return flowsFromRow(data)
}

/** The workflows a product is made of, as they were last saved (mkt_workflows; Builder › Product) — Marketing · Manage. */
export async function readPackFlows(): Promise<PackFlow[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_workflows')
  if (error) throw new Error(error.message)
  return packFlowsFromRow(data)
}

/** What Marketing sells, a draft each until Save (mkt_products; Builder › Product) — Marketing · Manage. */
export async function readPacks(): Promise<Pack[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_products')
  if (error) throw new Error(error.message)
  return packsFromRow(data)
}

/** Builder › Minutes' templates with their drafts (migs 20261023235800, 20261227060000) — Marketing · Manage. */
export async function readMinutesForms(): Promise<Form[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_templates')
  if (error) throw new Error(error.message)
  return formsFromRow(data)
}
/** …and what New Minutes offers: those saved — Marketing · Create. */
export async function readMinutesPicks(): Promise<MinPick[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_picker')
  if (error) throw new Error(error.message)
  return picksFromRow(data)
}
/** One minutes by its ID or database id (mig 20261227060000); a project's own says which project; null when none. */
export async function readMinutesDoc(key: string): Promise<MinDoc | { intake: true; project: string } | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_whole', { p_key: key })
  if (error) throw new Error(error.message)
  return minutesFromDoc(data)
}
/** …and what was changed on one that stands on its own since it was done, the latest first (mig 20261227220000). */
export async function readMinutesEdits(doc: Pick<MinDoc, 'id' | 'parts'>): Promise<Edit[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_changed', { p_id: doc.id })
  if (error) throw new Error(error.message)
  return editsFromRow(data, doc.parts)
}

/** Replace Person (④-5, mig 20261025036000) — Marketing · Manage: everybody who stands somewhere, and in how many places. */
export async function readReplaceCounts(): Promise<ReplaceCount[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_replace_people')
  if (error) throw new Error(error.message)
  return replaceCountsFromRow(data)
}

/** …one person's places, or null — nobody by that id. */
export async function readReplacePlaces(staff: string): Promise<ReplacePlaces | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_replace_places', { p_staff: staff })
  if (error) throw new Error(error.message)
  return replacePlacesFromRow(data)
}

/** Marketing's first month: nothing it has is older. */
const BEGAN = '2026-10-01'
/** The Tracking Dashboard (mig 20261227080000) — Marketing · Manage: the days an address asks for (else this month), the days
 * before them, the bars of its chart, and everybody's figures for each. Which day there is anything of is known once it has
 * answered: days that begin before it, and it is asked again. */
export async function readTracking(word: string | null, co: string | null): Promise<{ data: Tracking; runs: TrackRuns }> {
  const db = await client()
  const today = officeToday()
  const ask = async (first: string) => {
    const runs = trackRuns(word, today, first)
    const asked = runsAsked(runs)
    const { data, error } = await db.rpc('mkt_tracking', { p_from: asked[0].from, p_to: asked[0].to, p_co: co, p_spans: asked.slice(1) })
    if (error) throw new Error(error.message)
    return { data: trackingFromRow(data, asked), runs }
  }
  const got = await ask(BEGAN)
  const { first } = got.data
  return JSON.stringify(trackRuns(word, today, first)) === JSON.stringify(got.runs) ? got : ask(first)
}

/** The Product Builder's products, prices and versions, and the templates its pickers offer (mig 20261023235900) —
 * Marketing · Manage. */
export async function readProducts(): Promise<ProductBook> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_products')
  if (error) throw new Error(error.message)
  return productBookFromRow(data)
}

/** The Product Builder's Product List, packages on sale, quotations, clients and roster (mig 20261113100000) —
 * Marketing · Manage. */
export async function readQuoteBook(): Promise<QuoteBook> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_quote_book')
  if (error) throw new Error(error.message)
  return quoteBookFromRow(data)
}

/** The viewer's New Task drafts, newest first, without their forms (mig 20261025211000) — Marketing · Create. */
export async function readNewDrafts(): Promise<DraftRow[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_new_drafts')
  if (error) throw new Error(error.message)
  return draftsFromRow(data)
}

/** A product project's page — its product, its minutes, its trail (mig 20261024002000); null when none. */
export async function readProductProject(key: string): Promise<ProductProjectPage | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_project', { p_key: key })
  if (error) throw new Error(error.message)
  return productProjectFromRow(data)
}

/** Billing whole (Marketing View v2, note 17, mig 20261227100000) — the manager's: the companies, the products on the list, every line with its months. */
export async function readBillBook(): Promise<Book> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_bill_book')
  const book = error ? null : bookFromRow(data)
  if (!book) throw new Error(error?.message ?? 'Billing could not be read.')
  return book
}

/** The line of the billing a task is for, and those it may be for (mig 20261227234000) — the manager's; null for anybody else. One that cannot be read holds its task's page back in nothing. */
export async function readTaskBill(project: string): Promise<TaskBill | null> {
  const { data, error } = await (await client()).rpc('mkt_task_bill', { p_project: project })
  if (error) console.error('[marketing] a task’s bill could not be read', error.code)
  return error ? null : taskBillFromRow(data)
}

/** An outside client's billing details, for its page's Edit — the manager's; null for a group company. */
export async function readClientBill(sub: string): Promise<ClientBill | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_client_bill', { p_sub: sub })
  if (error) throw new Error(error.message)
  return clientBillFromRow(data)
}

/** A subsidiary's ⚡ Recent activity: the newest lines of its projects' trails (mig 20261024005000). */
export async function readSubFeed(sub: string, limit = 20): Promise<SubFeedEvent[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_sub_feed', { p_sub: sub, p_limit: limit })
  if (error) throw new Error(error.message)
  return subFeedFromRow(data)
}

/** A project's Ads report — its setup, its reports, whether the PIC has a link (mig 20261025235800) — Marketing · View. */
export async function readAdsPage(project: string): Promise<AdsPage> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_ads_page', { p_project: project })
  if (error) throw new Error(error.message)
  return adsPageFromRow(data)
}

/** A subsidiary's own key dates, by day (mig 20261025235500) — Marketing · View. */
export async function readSubKeyDates(sub: string): Promise<MktKeyDate[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_key_dates', { p_sub: sub })
  if (error) throw new Error(error.message)
  return keyDatesFromRow(data)
}

/** The Library but for its files (mig 20261227090000): the companies and their folders, the links that are out, the tasks
 * a file may go on. */
export async function readLibTree(): Promise<LibTree> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_lib_tree')
  if (error) throw new Error(error.message)
  return treeFromRow(data)
}

/** Its files, as asked, 200 at a time: a folder's, the newest of a place, a search's, what was deleted. */
export async function readLibPage(ask: LibAsk): Promise<LibPage> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_lib_list', { p_ask: ask })
  if (error) throw new Error(error.message)
  return pageFromRow(data)
}

/** Finished tasks (2026-12-20, mig 20261220180000): the viewer's, or every one in Marketing. */
export async function readDoneTasks(mine: boolean): Promise<DoneRow[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_done_tasks', { p_mine: mine })
  if (error) throw new Error(error.message)
  return doneFromRow(data)
}

/** The Content Tracker (2026-12-20, mig 20261220240000): every content, and what its form offers. */
export async function readContents(): Promise<ContentBook> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_contents_list')
  if (error) throw new Error(error.message)
  return contentsFromRow(data)
}

/** The contents made for a task (2026-12-24, mig 20261224190000), for its page. */
export async function readTaskContents(project: string): Promise<TaskContent[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_task_contents', { p_project: project })
  if (error) throw new Error(error.message)
  return taskContentsFromRow(data)
}

/** The Ideation Bank (2026-12-20, mig 20261220180000): every idea, and the subsidiaries one may be for. */
export async function readIdeas(): Promise<IdeaBank> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_ideas_list')
  if (error) throw new Error(error.message)
  return ideasFromRow(data)
}

/** Marketing's campaigns that run on any of these days — left out: every one (2026-12-27, mig 20261227050000). None while
 * the database has not the function yet. */
export async function readCampaigns(range: { from?: string; until?: string } = {}): Promise<{ today: string; rows: CampRow[] }> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_campaign_list', { p_from: range.from ?? null, p_to: range.until ?? null })
  if (error?.code === 'PGRST202') return { today: '', rows: [] }
  if (error) throw new Error(error.message)
  return campaignsFromRow(data)
}

/** What falls on a day beside the tasks and the campaigns (2026-12-27, mig 20261227055000): the dates the minutes set, the
 * holidays, the companies' key dates. Nothing while the database has not the function yet. */
export async function readCalendar(range: { from: string; to: string }): Promise<CalendarRead> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_calendar', { p_from: range.from, p_to: range.to })
  if (error?.code === 'PGRST202') return NO_CALENDAR
  if (error) throw new Error(error.message)
  return calendarFromRow(data)
}

/** One campaign, whole, by its ID or its database id; null when none. */
export async function readCampaign(key: string): Promise<CampDoc | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_campaign', { p_key: key })
  if (error) throw new Error(error.message)
  return campaignFromDoc(data)
}

/** What was said on a page — a task, a sub-task, a campaign, minutes — by its ID or its database id; null when there is no such page. */
export async function readTalkOf(key: string): Promise<TalkDoc | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_talk', { p_key: key })
  if (error) throw new Error(error.message)
  return talkFromRow(data)
}

/** What a campaign is made with: the companies, the holidays, the products of whom the portal has a list. */
export async function readCampKit(): Promise<CampKit> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_campaign_kit')
  if (error) throw new Error(error.message)
  return campKitFromRow(data)
}

/** Every meeting minutes written (2026-12-20, mig 20261220120000). */
export async function readMinutesList(): Promise<MinutesList> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_list')
  if (error) throw new Error(error.message)
  return minutesListFromRow(data)
}

/** A task's files from the Library (⑥-4), newest first. */
/** The shared option lists by their names (③d-2, mig 20261025191000) — a choice that names one offers its options. */
export async function readOptionLists(): Promise<OptionLists> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_option_lists')
  if (error) throw new Error(error.message)
  return optionListsFromRow(data)
}

export async function readTaskFiles(project: string): Promise<TaskFile[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_task_library', { p_project: project })
  if (error) throw new Error(error.message)
  return taskFilesFromRow(data)
}

/** The viewer's own space (⑦-1, mig 20261024007500) — the design's default before the first save. */
export async function readSpace(): Promise<Space> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_space')
  if (error) throw new Error(error.message)
  return spaceFromRow(data)
}

/** This quarter's trophies, counted by `mkt_pet()` (⑦-5, mig 20261025037000); null off Marketing's roster. */
export async function readTrophies(): Promise<TrophyStats | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_pet')
  if (error) throw new Error(error.message)
  return trophiesFromRow(data)
}

/** The viewer's own Working Buddies and the work they see (2026-12-23, mig 20261224170000). */
export async function readBuddy(): Promise<BuddyData> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_buddy')
  if (error) throw new Error(error.message)
  return buddyFromRow(data)
}

/** The viewer's chats (⑦-3, mig 20261025039000): the lobby's last message, each teammate's last with them, unread. */
export async function readChatList(): Promise<ChatList> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_chat_list')
  if (error) throw new Error(error.message)
  return chatListFromRow(data)
}

/** Chat review (⑦-3b, mig 20261025039500): the people whose chat may be opened and every record — a full-access title's
 * own login only. Null for anybody else (the page is not theirs). */
export async function readChatReviewLog(): Promise<ChatReviewLog | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_chat_review_log')
  if (error?.code === '42501') return null
  if (error) throw new Error(error.message)
  return reviewLogFromRow(data)
}

/** The lobby (⑦-4, migs 20261025038000 and 20261224170000): Marketing's roster with a login, by their buddies. */
export async function readLobby(): Promise<LobbyMate[]> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_lobby')
  if (error) throw new Error(error.message)
  return lobbyFromRow(data)
}

/** Everybody's homes (27 Dec 2026, mig 20261227130000): one's own — its room, its models with their files, its trophies this
 * quarter, its hearts — and each colleague's as it stands: a visit and the park are drawn from the same read. */
export async function readHomes(): Promise<Homes> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_homes')
  if (error) throw new Error(error.message)
  return homesOf(data)
}

/** The lobby's newest messages (⑦-3), so that the Home's chat is there at once. Null when they could not be read. */
export async function readLobbyTalk(): Promise<ChatThread | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_chat_thread', { p_with: LOBBY, p_before: null })
  return error ? null : chatThreadFromRow(data)
}

/** One project by its id or Track ID — its stages' work, its trail, its series (mig 20261023234000); null when none. */
export async function readTask(key: string): Promise<MktTaskPage | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_project', { p_key: key })
  if (error) throw new Error(error.message)
  return taskFromRow(data)
}

/** A company's products (Marketing View v2 — note 15, mig 20261227110000): on or off, their series, how far what is written of each
 * is; its series; the names an item of a story is offered. */
export async function readShop(code: string): Promise<Shop> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_list', { p_brand: code })
  if (error) throw new Error(error.message)
  return shopFromRow(data)
}

/** All of them whole, for whoever reads through them at once (the AI connector). */
export async function readStories(code: string): Promise<{ shop: Shop; docs: ProductDoc[] }> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_list', { p_brand: code, p_whole: true })
  if (error) throw new Error(error.message)
  const rows = (data as { rows?: unknown[] } | null)?.rows ?? []
  return { shop: shopFromRow(data), docs: rows.flatMap(r => productFromRow(r) ?? []) }
}

/** One product, whole, by its id, its name or its code; null when none. */
export async function readProduct(code: string, key: string): Promise<ProductDoc | null> {
  const db = await client()
  const { data, error } = await db.rpc('mkt_product', { p_brand: code, p_key: key })
  if (error) throw new Error(error.message)
  return productFromRow(data)
}
