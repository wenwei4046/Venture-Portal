import { BLOCK_LABEL, cellsOf, isToggle, linkOf, type BlockKind } from '@/lib/marketing/blocks'
import s from './canvas-block.module.css'

// A canvas's free block as the task page (and the Marketing app) reads it — never filled in, only read (lib/marketing/
// blocks.ts). A synced table is drawn by the page itself, with the other stage's rows.

export default function CanvasBlock({ block, label, body, n = 1 }: { block: BlockKind; label: string; body?: string; n?: number }) {
  if (block === 'divider') return <hr className={s.divider} />
  if (block === 'table') {
    const cells = cellsOf(body)
    return (
      <div className={s.tableWrap}>
        <table className={s.table} aria-label={label || BLOCK_LABEL.table}>
          <tbody>{cells.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
        </table>
      </div>
    )
  }
  if (block === 'link') {
    const href = linkOf(body)
    return href ? <a className={s.link} href={href} target="_blank" rel="noreferrer">↗ <span>{label || href}</span></a> : null
  }
  if (isToggle(block)) {
    return (
      <details className={`${s.toggle}${block === 'toggle1' ? ` ${s.h1}` : block === 'toggle2' ? ` ${s.h2}` : ''}`}>
        <summary>{label}</summary>
        <div className={s.toggleBody}>{body}</div>
      </details>
    )
  }
  if (block === 'h1') return <h3 className={s.h1}>{label}</h3>
  if (block === 'h2') return <h4 className={s.h2}>{label}</h4>
  if (block === 'callout') return <div className={s.callout}><span aria-hidden="true">📌</span><span>{label}</span></div>
  if (block === 'bullet' || block === 'number') {
    return <div className={s.item}><span className={s.mark} aria-hidden="true">{block === 'bullet' ? '•' : `${n}.`}</span><span>{label}</span></div>
  }
  return <p className={s.text}>{label || ' '}</p>
}
