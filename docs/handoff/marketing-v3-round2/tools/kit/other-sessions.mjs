// Which other sessions of this PC spoke of a subject lately: node other-sessions.mjs <hours> <regex> — the person's own messages only
import fs from 'node:fs'
import path from 'node:path'
const [hours, re] = process.argv.slice(2), want = new RegExp(re, 'i'), root = 'C:/Users/wenwe/.claude/projects', me = '64d1078b-fc08-4db7-8b45-bedfec164d1a'
for (const d of fs.readdirSync(root)) {
  let files = []; try { files = fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.jsonl')) } catch { continue }
  for (const f of files) {
    const p = path.join(root, d, f), st = fs.statSync(p)
    if (Date.now() - st.mtimeMs > hours * 3600e3 || f.startsWith(me)) continue
    const said = []
    let title = ''
    for (const l of fs.readFileSync(p, 'utf8').split('\n')) {
      if (!l) continue
      let j; try { j = JSON.parse(l) } catch { continue }
      if (j.type === 'custom-title' || j.type === 'ai-title' || j.type === 'agent-name') title = j.customTitle ?? j.aiTitle ?? j.agentName ?? title
      if (j.type !== 'user' || j.isMeta || j.isSidechain) continue
      const c = j.message?.content, t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text).join('\n') : ''
      if (!t || t.startsWith('<') || t.startsWith('[SYSTEM') || t.startsWith('This session is being continued')) continue
      if (want.test(t)) said.push(`${j.timestamp?.slice(5, 16)} ${t.replace(/\s+/g, ' ').slice(0, 420)}`)
    }
    console.log(`\n== ${d.slice(-40)} / ${f.slice(0, 8)} · ${title} · touched ${new Date(st.mtimeMs + 8 * 3600e3).toISOString().slice(5, 16)} KL · ${said.length} messages match`)
    for (const s of said.slice(-6)) console.log('  ', s)
  }
}
