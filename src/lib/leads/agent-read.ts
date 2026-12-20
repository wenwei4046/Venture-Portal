import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { KnowledgeCard } from './ai'
import type { AgentDocument } from './ai-model'
import { agentCards, answersPrompt, readable, settingsOf, settingsPrompt, type AgentMore, type DataFile } from './agent'
import { memoryCards, memoryOf, orderedPrompt, questionNotes, type AgentMemory } from './agent-memory'
import { agentAutoFiles, folderPath, knowledgeText, linkDue, readPlan, READ_STATE_LABEL, TEXT_BUDGET, type DataFolder, type ReadState, type TakenAs } from './data-center'
import { textKind } from './file-text'
import { readAndKeep } from './file-text-server'
import { forBrand, isLive, type LeadInfo } from './info'
import { readLink } from './link-read'
import type { LeadOutlet } from './outlets'
import type { QuickReply } from './quick'

type Read<T> = { ok: true; data: T } | { ok: false }

async function read<T>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<Read<T>> {
  const { data, error } = await client.rpc(fn, args)
  return error ? { ok: false } : { ok: true, data: data as T }
}

/** What Try it hands in from the page as it stands (saved or not). */
export type AgentOverride = Pick<AgentMore, 'settings' | 'answers' | 'playbook' | 'knowledge'> & Partial<Pick<AgentMemory, 'memory' | 'fileQs'>>

/** The conversation being answered, when there is one (not Try it). */
export interface AgentChat { contactId?: string; outletId?: string | null }

type Earlier = Array<{ brand: string; channel: string; lastAt: string; messages: Array<{ in: boolean; body: string }> }>

/**
 * The agent's knowledge for a brand: its settings, then every source How it learns lists, in that order (Lead View
 * v3 § 5 — Fixed memory, How to reach the goal and its lines, Fixed answers, This customer, Earlier chats with this
 * customer, the chat's outlet's lines, the Sales playbook, the files and links with their question instructions,
 * General info, Current promotions, Collected memory, and the brand's own sources), a source switched off left out.
 * The cards it may cite (General info, fixed answers, files, and the memory lines so a reply can name them), and the
 * files it reads attached — PDFs, pictures and text, at most six and 24 MB. Read with the client it is handed: a
 * person's session (a draft, Try it) or the webhook's service role (the AI Agent answering by itself). Null before mig
 * 20261023200000 (the draft runs as before).
 */
export async function agentMore(client: SupabaseClient, brandId: string, today: string, override?: AgentOverride, chat?: AgentChat) {
  const [more, info, dataFiles, folders, quick, outlets, earlier] = await Promise.all([
    read<AgentMore & Partial<AgentMemory>>(client, 'lead_ai_more', { p_brand: brandId }),
    read<LeadInfo>(client, 'lead_info', {}),
    read<DataFile[]>(client, 'lead_data_files', {}),
    read<DataFolder[]>(client, 'lead_data_folders', {}),
    read<QuickReply[]>(client, 'lead_quick_replies', {}),
    read<LeadOutlet[]>(client, 'lead_outlets', {}),
    chat?.contactId ? read<Earlier>(client, 'lead_ai_earlier', { p_contact: chat.contactId }) : Promise.resolve({ ok: false } as Read<Earlier>),
  ])
  if (!more.ok) return null
  const m = { ...more.data, ...(override ?? {}) }
  const mem = memoryOf(m)
  const settings = settingsOf(m.settings)
  const on = (k: string) => k === 'fixed' || !settings.learn.off[k]
  const all = dataFiles.ok ? dataFiles.data : []
  const allFolders = folders.ok ? folders.data : []
  // Since 2026-12-11 (mig 20261211130000): every file and link of the brand's folder and Shared, unless Knowledge
  // switched it off, for this chat's outlet (a file for other outlets is left out). Before Knowledge was saved: the same.
  const outletList = outlets.ok ? outlets.data : []
  const outletName = (id: string) => outletList.find(o => o.id === id)?.name ?? 'an outlet'
  const rows = !on('know') ? [] : agentAutoFiles(brandId, all, allFolders, m.knowledge ?? [], today, chat?.outletId)
  const files: DataFile[] = rows.map(r => r.file)
  const where = (f: DataFile) => { const p = folderPath(f, allFolders); return p ? `${p} › ${f.name}` : f.name }
  // Each file's words as the server read them once (lead_file_texts); one not read yet (or replaced) is read now —
  // three at most a reply, the rest wait for the Data Center's own reading.
  const fileRows = rows.filter(r => r.file.kind === 'file')
  const texts = fileRows.length ? await read<Array<{ id: string; ver: number; textVer: number | null; content: string; pages: number; error: string }>>(client, 'lead_file_texts', { p_ids: fileRows.map(r => r.file.id) }) : { ok: false as const }
  const textOf = new Map((texts.ok ? texts.data : []).map(t => [t.id, t]))
  let readNow = 0, budget = TEXT_BUDGET
  const taken: Array<{ file: DataFile; as: TakenAs; text?: string; why?: string; outlets: string[] }> = []
  const toAttach: DataFile[] = []
  for (const r of fileRows) {
    const f = r.file
    const kind = textKind(f)
    let t = textOf.get(f.id)
    if (kind && f.path && (!t || t.textVer !== t.ver) && readNow < 3 && f.sizeBytes <= 20_000_000) {
      readNow++
      const got = await readAndKeep(client, f)
      if (got) t = { id: f.id, ver: f.ver, textVer: f.ver, content: got.text, pages: got.pages, error: got.error }
    }
    const fresh = !!t && t.textVer === t.ver
    if (kind && fresh && t!.content) {
      if (t!.content.length > budget) { taken.push({ file: f, as: 'not-read', why: 'too much text with the other files this time', outlets: r.outlets }); continue }
      budget -= t!.content.length
      taken.push({ file: f, as: 'text', text: t!.content, outlets: r.outlets })
    } else if (kind && fresh && t!.error) {
      taken.push({ file: f, as: 'not-read', why: t!.error, outlets: r.outlets })
    } else if (readable(f) === 'pdf' || readable(f) === 'image' || readable(f) === 'text') {
      // A scan (a PDF of pictures), a picture, or a file not read yet: attached as before, within the model's limits.
      toAttach.push(f)
    } else {
      taken.push({ file: f, as: 'not-read', why: 'the AI can’t read this type (use PDF, Excel, Word or a note)', outlets: r.outlets })
    }
  }
  const plan = readPlan(toAttach)
  const documents: AgentDocument[] = []
  for (const { file: f, state } of plan) {
    const outletsFor = rows.find(r => r.file.id === f.id)?.outlets ?? []
    if (state !== 'read' || !f.path) { taken.push({ file: f, as: 'not-read', why: state === 'read' ? undefined : READ_STATE_LABEL[state as Exclude<ReadState, 'read' | 'link'>]?.replace(/^Not read — /, ''), outlets: outletsFor }); continue }
    const { data } = await client.storage.from('lead-data').download(f.path)
    if (!data) { taken.push({ file: f, as: 'not-read', outlets: outletsFor }); continue }
    const buf = Buffer.from(await data.arrayBuffer())
    const how = readable(f), title = where(f), context = [`card id file-${f.id}`, (f.category ?? '').trim()].filter(Boolean).join(' · ')
    if (how === 'pdf') documents.push({ kind: 'pdf', title, context, base64: buf.toString('base64') })
    else if (how === 'text') documents.push({ kind: 'text', title, context, text: buf.toString('utf8').slice(0, 200_000) })
    else documents.push({ kind: 'image', title, context, base64: buf.toString('base64'), mediaType: (f.mime as 'image/png') || 'image/png' })
    taken.push({ file: f, as: how === 'image' ? 'picture' : 'attached', outlets: outletsFor })
  }
  const links = await linkPages(client, files.filter(f => f.kind === 'link'))
  // A link's own ASKED ABOUT (a file's and a folder's go with the outline, under the file and the folder).
  const linkAsks = files.filter(f => f.kind === 'link').map(f => ({ f, notes: questionNotes(mem.fileQs, [f.id]) })).filter(x => x.notes.length)
  const knowledge = [
    knowledgeText(taken, allFolders, mem.fileQs, outletName),
    linkAsks.length ? `How to answer questions about these web pages:\n${linkAsks.map(x => `- ${x.f.url}\n${x.notes.map(n => `  - ${n}`).join('\n')}`).join('\n')}` : '',
    links.length ? `Web pages the brand keeps (their words as last read):\n${links.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n')
  const fileBody = new Map(taken.map(p => [p.file.id, [
    `Folder: ${folderPath(p.file, allFolders) || 'the brand’s folder'}`,
    p.as === 'text' ? '(read as text)' : p.as === 'not-read' ? '(not read)' : '(attached document)',
  ].join('\n')]))
  // Current promotions: General info cards of a promotions category, live today, for this brand.
  const promos = info.ok
    ? info.data.cards.filter(c => isLive(c, today) && forBrand(c, brandId) && /promo/i.test(info.data.cats.find(k => k.id === c.catId)?.label ?? ''))
    : []
  const earlierText = earlier.ok && earlier.data.length
    ? earlier.data.map(e => `<earlier brand="${e.brand}" channel="${e.channel}" last="${e.lastAt.slice(0, 10)}">\n${e.messages.map(x => `[${x.in ? 'Customer' : 'Us'}] ${x.body}`).join('\n')}\n</earlier>`).join('\n')
    : ''
  // The Data Center's quick replies are CS's own words; the agent may use them as fixed answers (the handoff).
  const quickLines = (quick.ok ? quick.data : []).filter(q => q.brandId === null || q.brandId === brandId).map(q => `- ${q.body}`)
  const system = [
    settingsPrompt(settings),
    orderedPrompt(settings.learn, {
      howGoal: settings.howGoal, memory: mem.memory, outletId: chat?.outletId ?? null, outletName: chat?.outletId ? outletList.find(o => o.id === chat.outletId)?.name : undefined,
      answers: answersPrompt(m.answers, []), playbook: answersPrompt([], m.playbook), knowledge,
      earlier: earlierText, promotions: promos.map(c => `- ${c.name}: ${[...c.fields.filter(x => x.value.trim()).map(x => `${x.label} ${x.value}`), c.note.trim()].filter(Boolean).join('; ')}`).join('\n'),
    }),
    quickLines.length ? `# Quick replies Customer Service uses (reuse them word for word when they answer the question)\n${quickLines.join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
  // Knowledge › General info: the cards switched off for this brand's agent; none when General info is not read.
  const infoFor = info.ok && on('gen') ? { ...info.data, cards: info.data.cards.filter(c => !settings.infoOff.includes(c.id)) } : null
  const memCards = memoryCards(mem.memory, chat?.outletId).filter(c => {
    const line = mem.memory.find(x => `mem-${x.id}` === c.id)
    return line && (line.kind === 'fixed' || on(line.kind === 'goal' ? 'how' : line.kind === 'outlet' ? 'outlet' : 'col'))
  }) as KnowledgeCard[]
  return {
    settings,
    ask: { system, documents },
    /** This customer switched off: the conversation is sent without what we know about them. */
    factsOff: !on('cust'),
    cards: (old: KnowledgeCard[]) => [...agentCards(old, infoFor, brandId, today, on('faq') ? m.answers : [], files, f => fileBody.get(f.id)), ...memCards],
  }
}

/** The memory lines a reply named (`mem-…` in its used cards), for the figures. */
export function usedMemory(used: Array<{ id: string }>): string[] {
  return used.filter(u => u.id.startsWith('mem-')).map(u => u.id.slice(4))
}

/**
 * The agent's web links: each one's words as Check now last kept them, read again (not kept — only the Data Center's
 * Check now keeps) when that reading is older than the link's frequency. Five links, 20,000 characters each at most.
 */
async function linkPages(client: SupabaseClient, links: DataFile[]): Promise<string[]> {
  if (!links.length) return []
  const pick = links.slice(0, 5)
  const kept = await read<Array<{ id: string; content: string; checkedAt: string | null }>>(client, 'lead_link_text', { p_ids: pick.map(l => l.id) })
  const now = Date.now()
  return Promise.all(pick.map(async l => {
    let text = (kept.ok ? kept.data.find(k => k.id === l.id)?.content : '') ?? ''
    if (linkDue(l, now) || !text) {
      const fresh = await readLink(l.url ?? '')
      if ('text' in fresh) text = fresh.text
    }
    return text ? `<page url="${l.url}">\n${text.slice(0, 20_000)}\n</page>` : `- ${l.url} (could not be read)`
  }))
}
