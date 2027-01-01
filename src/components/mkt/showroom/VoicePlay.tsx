'use client'

import { useRef, useState, type ReactNode } from 'react'
import { onlyOneAudio, takeTurn } from '@/components/member/crm/shared/one-audio'
import { voiceTime } from '@/lib/leads/visits'
import { Icon } from '../frame/icons'

onlyOneAudio()

/** One recording of why, heard where it stands: on the showroom's link before it is saved; after, on Lead View's Showroom visits and on Showroom
 *  Link › Customers. Nothing of it is fetched before it is pressed, one plays at a time, and the row it stands in is not pressed with it. */
export default function VoicePlay({ src, seconds, className, children }: { src: string; seconds: number; className?: string; /** Between the sign and the time; `done`: how far it is, 0 to 1. */ children?: (done: number) => ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const [no, setNo] = useState(false)
  const press = () => {
    const a = audio.current
    if (!a) return
    if (on) return a.pause()
    if (no) { setNo(false); a.load() }
    takeTurn(a)
    void a.play().catch(() => {})
  }
  return (
    <button type="button" className={className} aria-label={`${on ? 'Pause' : 'Play'} the recording, ${voiceTime(seconds)}`} onClick={e => { e.stopPropagation(); press() }}>
      <audio ref={audio} src={src} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onTimeUpdate={e => setAt(e.currentTarget.currentTime)} onEnded={() => { setOn(false); setAt(0) }} onError={() => { setOn(false); setNo(true) }} />
      <Icon name={on ? 'pause' : 'play'} />
      {children?.(Math.min(1, at / seconds))}
      <b role={no ? 'alert' : undefined}>{no ? 'It could not be played' : voiceTime(on || at ? at : seconds)}</b>
    </button>
  )
}
