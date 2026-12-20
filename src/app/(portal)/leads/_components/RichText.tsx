import { richPieces } from '@/lib/leads/rich'

/**
 * A message's words with Messenger's *bold* and _italic_ drawn as they will read (2026-10-29), its web addresses as
 * links in a new tab (2026-12-14). `flat`: inside a button, where a link can only be shown.
 */
export default function RichText({ text, flat }: { text: string; flat?: boolean }) {
  return (
    <>
      {richPieces(text).map((p, i) => {
        const body = p.bold ? <strong>{p.text}</strong> : p.italic ? <em>{p.text}</em> : p.text
        if (!p.href) return <span key={i}>{body}</span>
        const style = { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2, overflowWrap: 'anywhere' } as const
        return flat
          ? <span key={i} style={style}>{body}</span>
          : <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" style={style} onClick={e => e.stopPropagation()}>{body}</a>
      })}
    </>
  )
}
