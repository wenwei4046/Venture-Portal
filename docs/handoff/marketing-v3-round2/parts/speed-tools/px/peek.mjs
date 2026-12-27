process.chdir('C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-speed')
const S = await import('file:///C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/a/r2-speed/px/samples.mjs')
const CODE = /^(TSK|RCR|MKT|MIN|CMP|CAMP|MM)-[A-Z0-9-]+$/
const where = new Map()
const walk = (v, path, fn) => {
  if (typeof v === 'string') { if (CODE.test(v)) { const k = fn + ' ' + path.replace(/\.\d+/g, '[]'); where.set(k, (where.get(k) ?? 0) + 1) } return }
  if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}.${i}`, fn))
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, CODE.test(k) ? `${path}.{code}` : `${path}.${k}`, fn)
}
walk(S.sampleSpaceBoard('Rachel'), '', 'mkt_board')
walk(S.sampleTask('TSK-2990-2612-008', 'Rachel'), '', 'mkt_project')
walk(S.sampleSpaceWork('Rachel'), '', 'mkt_space_work')
walk(S.sampleTalk('TSK-2990-2612-009', 'Rachel'), '', 'mkt_talk')
walk(S.sampleTalkCounts('Rachel'), '', 'mkt_talk_counts')
walk(S.sampleCampaigns('Rachel'), '', 'mkt_campaign_list')
walk(S.sampleMinutes(), '', 'mkt_minutes_list')
walk(S.sampleCalendar(), '', 'mkt_calendar')
walk(S.sampleBuddy(), '', 'mkt_buddy')
walk(S.sampleTrackRow(null), '', 'mkt_tracking')
walk(S.sampleBookRow(), '', 'mkt_bill_book')
walk(S.sampleMine('Rachel'), '', 'my_payment_requests')
for (const [k, n] of where) console.log(String(n).padStart(5), k)
const t = S.sampleTask('TSK-2990-2612-008', 'Rachel')
console.log(JSON.stringify(t).slice(0, 1800))
