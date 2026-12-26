import s from './frame.module.css'

// Whose it is (note 01): a company's mark — the five that have one, public/mkt/co — else its name, short. Marketing's own
// for what belongs to no company.

const MARKS: Record<string, { file: string; size?: string }> = {
  '2990': { file: '2990' }, CAR: { file: 'car', size: '100% auto' }, HC: { file: 'hc' }, DC: { file: 'dc' }, CONTS: { file: 'conts' },
}
/** The word a company without a mark is known by. */
const WORDS: Record<string, string> = { HK: 'HOOKKA', OHN: 'OHANA' }

export default function CoMark({ co, className = '' }: { co: { code: string; name: string }; className?: string }) {
  const mark = MARKS[co.code]
  if (!mark) return <b className={`${s.co} ${s.coName} ${className}`} title={co.name}>{WORDS[co.code] ?? co.name.split(/\s+/)[0]}</b>
  return (
    <span
      className={`${s.co} ${className}`}
      data-co={co.code}
      style={{ backgroundImage: `url(/mkt/co/${mark.file}.png)`, backgroundSize: mark.size }}
      role="img"
      aria-label={co.name}
      title={co.name}
    />
  )
}
