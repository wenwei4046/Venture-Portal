import type { AttRequest } from '@/lib/attendance/types'
import type { MeData } from '@/lib/me/types'
import { officeDay, officeTime } from '@/lib/office-time'
import { can } from '@/lib/permissions'
import { canAccessMeetingRooms } from '@/lib/roles'
import { ToolProblem, choice, day, flag, listTool, month, optionalMonth, text, tool, wholeNumber, type PortalTool, type ToolContext } from '../tool'
import { finds, onPortal, r2, said } from './shape'

/**
 * What everybody has, as tools (2026-12-25): one's own record, days, pay, requests and letters — the readers answer for
 * whoever asks, so nobody else's is ever here — and the meeting rooms.
 */

/** A moment on the office's clock, and its day. */
const at = (iso: string | null | undefined) => (iso ? officeTime(iso).format('YYYY-MM-DD HH:mm') : null)
const dayOf = (iso: string | null | undefined) => (iso ? officeDay(iso).format('YYYY-MM-DD') : null)

/** What a function answered. A refusal goes to the agent in the database's own words. */
function answered({ data, error }: { data: unknown; error: { code?: string; message: string } | null }): unknown {
  if (!error) return data
  throw ['42501', '22023', 'P0001'].includes(error.code ?? '') ? new ToolProblem(error.message) : new Error(error.message)
}

/** A shared login (principal@, hr@ …) is no person: said, so that an empty answer is not read as "none this month". */
const nobody = (ctx: ToolContext, what: string) => ({ note: `${ctx.user.name} is signed in with a login that is on no People record — a shared one, or one HR has not linked yet — so it has no ${what} of its own.` })

/** One's own month, requests, leave and the settings they are reckoned with; null for a login on no People record. */
async function ownMonth(ctx: ToolContext, ym: string): Promise<(MeData & { me: NonNullable<MeData['me']> }) | null> {
  const [{ meDataOf }, answer] = await Promise.all([import('@/lib/me/parse'), ctx.db.rpc('att_me', { p_month: `${ym}-01` })])
  const d = meDataOf(answered(answer))
  return d?.me ? { ...d, me: d.me } : null
}

/** One's own attendance request — leave, overtime, a correction … — in Me's words: where it stands and with whom. */
async function requestRow(r: AttRequest, d: MeData & { me: NonNullable<MeData['me']> }) {
  const { meStatus, requestAmount, requestTitle, requestWhen, trailOf } = await import('@/lib/me/requests')
  return said({
    number: r.ref,
    what: requestTitle(r, d.leaveTypes),
    when: requestWhen(r),
    from: r.from,
    to: r.to === r.from ? null : r.to,
    amount: r.kind === 'profile' ? null : requestAmount(r, d),
    status: meStatus(r)[1],
    reason: r.reason,
    file: r.attachment,
    sent_at: at(r.sentAt),
    decided_at: at(r.decidedAt),
    steps: trailOf(r, d.me.name).slice(1).map(s => `${s.who} (${s.role}): ${s.state}${s.at ? ` · ${s.at}` : ''}`),
  })
}

export const EVERYONE: readonly PortalTool[] = [
  tool({
    name: 'my_profile',
    title: 'Me · Profile',
    area: 'Everyone',
    about: 'The person asking, as HR keeps them: name, staff number, title, department, whom they report to, when they joined, their own phone, email and address, who is called in an emergency, and a change of theirs still waiting for HR. The NRIC and the bank account are never given.',
    also: 'who am i my details profile title department upline manager joined staff number contact',
    async run(_, ctx) {
      const [{ meRecordOf }, { pendingProfile }, { changesOf }, { addressText }, record, own] = await Promise.all([
        import('@/lib/me/parse'), import('@/lib/me/profile'), import('@/lib/me/requests'), import('@/lib/address/address'), ctx.db.rpc('my_record'), ownMonth(ctx, ctx.month),
      ])
      const r = meRecordOf(answered(record))
      if (!r) return { found: 0, name: ctx.user.name, ...nobody(ctx, 'record') }
      const change = own ? pendingProfile(own) : null
      return said({
        name: r.name,
        staff_number: r.code,
        title: r.title,
        department: r.department,
        reports_to: r.upline,
        people_who_report_to_them: own?.reports || null,
        joined: r.hireDate,
        phone: r.phone,
        email: r.email,
        address: addressText(r.addressParts) ?? r.address,
        emergency_contact: [r.ecName, r.ecRel].filter(Boolean).join(' · '),
        change_waiting_for_hr: change ? `${change.ref}: ${changesOf(change).map(c => c.label).join(', ')}` : null,
      })
    },
  }),
  tool({
    name: 'my_attendance',
    title: 'Me · Attendance',
    area: 'Everyone',
    about: 'The person’s own attendance in a month, reckoned as HR closes it: whether they are clocked in now, each day’s IN and OUT with what the day counts as (present, late, incomplete = no OUT, absent = no punch, leave, off, holiday), the month’s totals, and what still needs a correction or an overtime claim before HR closes it.',
    also: 'clock in clock out punch late absent present days worked overtime ot timesheet today',
    input: { month: month() },
    async run(a, ctx) {
      const [{ meTodayOf }, { monthView, scheduleWords }, { todayCard }, { secOf }, own, now] = await Promise.all([
        import('@/lib/me/parse'), import('@/lib/me/month'), import('@/lib/me/today'), import('@/lib/me/format'), ownMonth(ctx, a.month), ctx.db.rpc('att_me_today'),
      ])
      const view = own ? monthView(own) : null
      if (!own || !view) return { found: 0, ...nobody(ctx, 'attendance') }
      const today = meTodayOf(answered(now))
      const card = today && a.month === ctx.month ? todayCard(today, secOf(today.now), ctx.today) : null
      const fact = (value: string | undefined) => (value === '—' ? null : value)
      return {
        month: a.month,
        ...said({ schedule: scheduleWords(own), now: card ? `${card.chip} · ${card.line}` : null }),
        [view.closed ? 'closed_by_hr_on' : 'hr_closes_it_on']: view.closeDay,
        totals: Object.fromEntries(view.totals.map(t => [t.label.toLowerCase().replace(/\W+/g, '_'), `${t.value} · ${t.note}`])),
        to_do: view.needs.map(n => `${n.title}. ${n.body}`),
        days: view.cells.filter(c => c.day <= own.workDay).map(c => {
          const { status, facts } = view.card(c.day)
          const [came, left, note] = facts.map(f => fact(f.value))
          return said({ day: c.day, counts_as: status, in: came, out: left, note })
        }),
      }
    },
  }),
  tool({
    name: 'my_leave',
    title: 'Me · Leave',
    area: 'Everyone',
    about: 'The person’s own leave this year: for each type the days they have, used, are waiting for and have left, and every leave request of theirs in the last 400 days — dates, days, reason, and who approved it, rejected it or still has it.',
    also: 'annual leave balance days left sick medical unpaid emergency leave applied approved mc holiday',
    async run(_, ctx) {
      const [{ balance, footnote, panels, tabTypes }, own] = await Promise.all([import('@/lib/me/leave'), ownMonth(ctx, ctx.month)])
      if (!own) return { found: 0, ...nobody(ctx, 'leave') }
      const notes = new Map(panels(own).map(p => [p.code, p.note]))
      const requests = await Promise.all(own.requests.filter(r => r.kind === 'leave').map(r => requestRow(r, own)))
      return {
        year: own.ledger.year,
        balances: tabTypes(own).map(t => {
          const b = balance(own, t)
          return said({ type: t.name, days_left: b?.left, days_in_all: b?.of, used: b?.used ?? 0, waiting: b?.pending ?? 0, note: notes.get(t.code) })
        }),
        note: footnote(own),
        waiting_for_a_decision: own.requests.filter(r => r.kind === 'leave' && r.status === 'pending').length,
        requests,
      }
    },
  }),
  tool({
    name: 'my_pay',
    title: 'Me · Payslip',
    area: 'Everyone',
    about: 'The person’s own pay, this year and last: each month’s gross and net and the day it was paid, or — for one month — every line of the slip: basic, allowances, overtime, commission, EPF, SOCSO, EIS, PCB and the other deductions. Only months already paid. Nobody else’s pay is here.',
    also: 'payslip salary pay slip net gross epf socso eis pcb commission deduction how much am i paid',
    input: { month: optionalMonth('One month’s whole slip, YYYY-MM. Every month’s gross and net when left out.') },
    async run(a, ctx) {
      const [{ meTodayOf, payslipsOf }, { openMonth, slipLines, slipNote }, slips, now] = await Promise.all([
        import('@/lib/me/parse'), import('@/lib/me/pay'), ctx.db.rpc('my_payslips'), ctx.db.rpc('att_me_today'),
      ])
      const paid = payslipsOf(answered(slips))
      const today = meTodayOf(answered(now))
      if (!today?.me) return { found: 0, ...nobody(ctx, 'payslip') }
      const open = openMonth(paid, today.workDay)
      const slip = (p: (typeof paid)[number]) => ({ month: p.month.slice(0, 7), ...said({ paid_on: p.paidOn }), gross: r2(p.gross), net: r2(p.net) })
      const pdf = (p: (typeof paid)[number]) => ({ download: { pdf: ctx.link(`/my-payslip/${p.month}`) } })
      if (!a.month) return { found: paid.length, payslips: paid.map(p => ({ ...slip(p), ...pdf(p) })), ...(open ? { this_month: `${open.name}: ${open.line}` } : {}) }
      const one = paid.find(p => p.month.startsWith(a.month!))
      if (!one) throw new ToolProblem(`No payslip of ${a.month} has been paid. ${paid.length ? `There are ${paid.map(p => p.month.slice(0, 7)).join(', ')}.` : ''}`.trim())
      return {
        ...slip(one),
        // As the slip lists them, what is taken off below nought: they come to the net.
        lines: slipLines(one).filter(l => l.kind === 'line').map(l => ({ item: l.label, amount: (l.value.startsWith('−') ? -1 : 1) * Number(l.value.replace(/[^\d.]/g, '')) })),
        note: slipNote(one),
        ...pdf(one),
      }
    },
  }),
  listTool({
    name: 'my_requests',
    title: 'My requests',
    area: 'Everyone',
    about: 'What the person asked for and where each stands, the open ones first: claims and direct payments sent to Finance (with the Marketing task or campaign each was for), requests to IT support, and attendance requests — overtime, punch corrections, extra manpower, a change of their record. Leave is in my_leave.',
    also: 'my claims reimbursement payment request it support ticket overtime correction status where is my claim paid',
    pages: ['/it-support'],
    input: {
      kind: choice('One kind alone.', ['all', 'payment', 'it', 'attendance'], 'all'),
      open_only: flag('Only what is not finished: not paid, not closed, not decided.'),
      search: text('Words in the number, what it was for or the note.'),
    },
    async run(a, ctx) {
      const [{ attachedLine, parseRequests, payeeOf, whatOf, whereItIs, whereItIsNote, whoPaysWords }, { editLines }, { CATEGORY_LABEL, STATUS_LABEL, itRequestsFromRow }] = await Promise.all([
        import('@/lib/payment-requests/model'), import('@/lib/payment-requests/edits'), import('@/lib/it-requests/model'),
      ])
      const wanted = (kind: 'payment' | 'it' | 'attendance') => a.kind === 'all' || a.kind === kind
      const [payments, tickets, own] = await Promise.all([
        wanted('payment') ? ctx.db.rpc('my_payment_requests') : null,
        wanted('it') ? ctx.db.rpc('my_it_requests') : null,
        wanted('attendance') ? ownMonth(ctx, ctx.month) : null,
      ])
      // An account without Claim is refused its requests: it has none.
      const claims = payments && payments.error?.code !== '42501' ? parseRequests(answered(payments)) : []
      const paid = claims.map(r => ({
        open: !['paid', 'cancelled'].includes(r.status), sent: r.submittedAt ?? r.createdAt,
        row: said({
          kind: r.kind === 'claim' ? 'Claim' : 'Direct payment', number: r.requestNo, what: whatOf(r), attached_to: attachedLine(r), amount: r.total, sent_on: dayOf(r.submittedAt), pays: payeeOf(r), borne_by: whoPaysWords(r),
          status: whereItIs(r).text, note: [whereItIsNote(r), r.status === 'rejected' ? r.rejectReason : null].filter(Boolean).join(': '), edited: editLines(r), files: r.files.map(f => f.name),
        }),
      }))
      const asked = (tickets ? itRequestsFromRow(answered(tickets)) : []).map(r => ({
        open: r.status !== 'closed', sent: r.createdAt,
        row: said({
          kind: `IT support · ${CATEGORY_LABEL[r.category]}`, number: r.ref, what: r.title, sent_on: dayOf(r.createdAt), status: STATUS_LABEL[r.status],
          note: r.status === 'fixed' ? 'IT says it is fixed: close it once it works.' : null, details: r.details,
          replies: r.notes.map(n => said({ at: at(n.at), by: n.side === 'it' ? `${n.authorName} (IT)` : n.authorName, says: n.body, set_to: n.statusTo ? STATUS_LABEL[n.statusTo] : null })),
          files: r.files.filter(f => !f.noteId).map(f => f.name),
        }),
      }))
      const days = await Promise.all((own?.requests ?? []).filter(r => r.kind !== 'leave').map(async r => ({ open: r.status === 'pending', sent: r.sentAt, row: { kind: 'Attendance', ...(await requestRow(r, own!)) } })))
      const all = [...paid, ...asked, ...days]
        .filter(x => (!a.open_only || x.open) && finds(a.search, ...Object.values(x.row).filter(v => typeof v === 'string')))
        .sort((x, y) => Number(y.open) - Number(x.open) || y.sent.localeCompare(x.sent))
      return { open: all.filter(x => x.open).length, ...onPortal(ctx, '/it-support'), rows: all.map(x => x.row) }
    },
  }),
  listTool({
    name: 'my_memos_and_letters',
    title: 'My memos',
    area: 'Everyone',
    about: 'The memos and letters addressed to the person, the ones still to be acknowledged first, then the newest: title, who sent it, when, whether they read it and acknowledged it, and what it says. A long text is cut short in a list; look for the one memo to have it whole.',
    also: 'memo announcement notice letter company policy circular acknowledge read',
    input: { search: text('Words in the title, the text or the sender.') },
    async run(a, ctx) {
      const { memoUnread, memoWaiting, memosInOrder, myMemosFromRow } = await import('@/lib/memos/model')
      const { staffId, memos } = myMemosFromRow(answered(await ctx.db.rpc('my_memos')))
      if (!staffId) return { ...nobody(ctx, 'memos'), rows: [] }
      const found = memosInOrder(memos).filter(m => finds(a.search, m.title, m.body, m.sender, m.kind))
      const whole = found.length <= 3
      return {
        not_read: memos.filter(memoUnread).length,
        to_acknowledge: memos.filter(memoWaiting).length,
        rows: found.map(m => said({
          title: m.title, kind: m.kind, from: m.sender, date: dayOf(m.publishedAt), read: !memoUnread(m),
          acknowledgement: m.requiresAck ? (m.acknowledgedAt ? `given ${at(m.acknowledgedAt)}` : 'still to be given') : null,
          text: whole || m.body.length <= 400 ? m.body : `${m.body.slice(0, 400)}…`, file: m.attachment?.name,
        })),
      }
    },
  }),
  listTool({
    name: 'my_files',
    title: 'My documents',
    area: 'Everyone',
    about: 'The documents HR opened to the person: the company’s (what HR shares with their department) and their own — their letters, and the files of their folder shared with them — each with its name, date and whether they opened it. Names only: a document is opened on the page.',
    also: 'documents files letter offer appointment handbook policy sop form personal folder',
    pages: ['/admin/documents'],
    input: { search: text('Words in the document’s name, its kind or its folder.') },
    async run(a, ctx) {
      const { letterState, myDocumentsFromRow, personalPath } = await import('@/lib/documentation/personal')
      const docs = myDocumentsFromRow(answered(await ctx.db.rpc('my_documents')))
      if (!docs?.staffId) return { ...nobody(ctx, 'documents'), rows: [] }
      const { company, personal } = docs
      const rows = [
        ...personal.letters.map(l => ({ whose: 'personal', kind: l.typeName, name: l.name, date: dayOf(l.at), state: letterState(l) })),
        ...personal.files.map(f => ({ whose: 'personal', kind: f.ext, name: f.name, folder: f.parent ? personalPath(personal, f.parent).slice(1).map(p => p.name).join(' / ') : null, date: dayOf(f.at), state: f.seen ? 'opened' : 'new' })),
        ...company.map(c => ({ whose: 'company', kind: c.ext, name: c.name, date: dayOf(c.uploadedAt), state: c.seen ? 'opened' : 'new' })),
      ]
        .map(said)
        .filter(r => finds(a.search, ...Object.values(r)))
        .sort((x, y) => String(y.date ?? '').localeCompare(String(x.date ?? '')))
      return { personal: personal.letters.length + personal.files.length, company: company.length, not_opened: rows.filter(r => r.state === 'new').length, ...onPortal(ctx, '/admin/documents'), rows }
    },
  }),
  listTool({
    name: 'my_notifications',
    title: 'Notifications',
    area: 'Everyone',
    about: 'What the bell told the person, newest first: hiring, rooms, requests to review, memos, IT support, shared bills, people and claims — the title, the words, when, and whether it was read. The last 200.',
    also: 'notification bell alert unread news updates',
    input: { unread_only: flag('Only the ones not read yet.'), search: text('Words in the notice.') },
    async run(a, ctx) {
      const { noticesFromRow } = await import('@/lib/push/notices')
      const { items, unread } = noticesFromRow(answered(await ctx.db.rpc('notifications_mine', { p_limit: 200 })))
      const rows = items
        .filter(n => (!a.unread_only || !n.read) && finds(a.search, n.title, n.body))
        .map(n => said({ at: at(n.at), about: n.kind, title: n.title, text: n.body, read: n.read }))
      return { unread, rows }
    },
  }),
  tool({
    name: 'my_team',
    title: 'Me · My team',
    area: 'Everyone',
    about: 'The person’s own line and team today: whom they report to, up to the top; each person who reports to them with whether they are in, late, on leave or not in yet and their time; the leave, overtime and corrections waiting for this person’s decision; and the others of their department with one word for today.',
    also: 'who is in today my staff subordinates reports upline manager department colleagues hierarchy waiting my approval leave request team attendance',
    async run(_, ctx) {
      const [{ meOrgOf, meTeamOf }, { STATUS_WORD, lineTiers, teamRows, waitItems }, own, org, team] = await Promise.all([
        import('@/lib/me/parse'), import('@/lib/me/org'), ownMonth(ctx, ctx.month), ctx.db.rpc('att_my_org'), ctx.db.rpc('att_my_team'),
      ])
      if (!own) return { found: 0, ...nobody(ctx, 'team') }
      const line = meOrgOf(answered(org))
      const mine = meTeamOf(answered(team))
      const names = new Set(mine.reports.filter(p => p.reportsToMe).map(p => p.id))
      return said({
        day: mine.today,
        reports_to: lineTiers(line).tiers.flatMap(t => t.cards).filter(c => c.person.inLine && !c.you).map(c => said({ name: c.person.name, title: c.person.title })).reverse(),
        who_report_to_them: teamRows(own, mine).map(r => said({ name: r.name, today: r.chip?.[1], detail: r.sub })),
        waiting_for_their_decision: waitItems(own, mine).map(w => said({ number: w.ref, from: w.who, what: w.title, when: w.when, amount: w.amount, reason: w.reason, balance: w.balance, decided_by: w.route })),
        others_in_the_department: line.people.filter(p => p.departmentId === line.departmentId && p.id !== line.me && !names.has(p.id)).map(p => said({ name: p.name, title: p.title, today: STATUS_WORD[p.status] })),
      })
    },
  }),
  tool({
    name: 'meeting_rooms',
    title: 'Meeting rooms',
    area: 'Everyone',
    about: 'The meeting rooms, day by day: how many each seats, who has it from when to when and for what, and the hours still free between 08:00 and 20:00. Today when no day is given. It books nothing: that is done on the page.',
    also: 'book a room booking free slot available schedule boardroom conference who is using',
    pages: ['/admin/rooms'],
    // The Revenue app's Profile › Book a room.
    tabs: ['rev.rooms'],
    may: user => canAccessMeetingRooms(user) || can(user, 'member_portal'),
    input: {
      day: day('The first day, YYYY-MM-DD. Today when left out.'),
      days: wholeNumber('How many days from it on.', 1, 31, 1),
      mine: flag('Only the bookings of the person asking.'),
    },
    async run(a, ctx) {
      const [{ readRoomsRange }, { SLOT, bookerName, bookingBadge, freeHalfHours, hm, shiftDay }] = await Promise.all([import('@/lib/rooms/read'), import('@/lib/rooms/model')])
      const read = await readRoomsRange(a.day, shiftDay(a.day, a.days - 1))
      if (!read.ok) throw new ToolProblem(read.reason)
      const { rooms, bookings } = read.data
      const now = officeTime()
      const free = (room: string, on: string) => {
        // A half hour already over is nobody's to take.
        const open = freeHalfHours(bookings, room, on).filter(m => on > ctx.today || (on === ctx.today && m + SLOT > now.hour() * 60 + now.minute()))
        const spans: Array<{ from: number; to: number }> = []
        for (const m of open) {
          const last = spans.at(-1)
          if (last?.to === m) last.to = m + SLOT
          else spans.push({ from: m, to: m + SLOT })
        }
        return spans.map(s => `${hm(s.from)}–${hm(s.to)}`)
      }
      const listed = bookings.filter(b => !b.cancelled && (!a.mine || b.mine)).sort((x, y) => x.from - y.from)
      return {
        rooms: rooms.map(r => said({ room: r.name, seats: r.seats, location: r.location, facilities: r.facilities })),
        bookings: listed.length,
        days: Array.from({ length: a.days }, (_, i) => shiftDay(a.day, i)).map(on => ({
          day: on,
          booked: listed.filter(b => b.day === on).map(b => said({
            room: b.roomName, from: hm(b.from), to: hm(b.to), for: b.title, booked_by: bookerName(b), department: bookingBadge(b).label, people: b.pax || null,
            attending: b.internal.map(p => p.name), guests: b.guests.map(g => [g.name, g.company].filter(Boolean).join(' · ')).filter(Boolean), reference: b.ref, theirs: b.mine || null,
          })),
          ...(a.mine || on < ctx.today ? {} : { free: Object.fromEntries(rooms.map(r => [r.name, free(r.id, on)])) }),
        })),
        ...onPortal(ctx, '/admin/rooms', { day: a.day === ctx.today ? undefined : a.day }),
      }
    },
  }),
]
