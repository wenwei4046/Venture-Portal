import type { VoiceWords as Voice } from '@/lib/leads/voice/for-ai'
import { piecesOf } from '@/lib/leads/voice/words'
import s from './voice-words.module.css'

/**
 * What a voice note says, under its player, on the computer and the phone (2027-01-02, mig 20270109100000; the user: "Inbox 语音下面看得到字", "听不清楚就
 * 标出来"). A word not heard for sure has a dotted line under it and a "?". Nothing while it is still being written down.
 */
export default function VoiceWords({ voice }: { voice?: Voice | null }) {
  if (!voice || voice.label === 'wait' || voice.label === 'busy') return null
  const state = voice.label === 'unclear' ? 'Hard to hear' : voice.label === 'empty' ? 'Nothing said' : voice.label === 'failed' ? 'Not written down' : ''
  return (
    <div className={s.words}>
      {voice.words ? <p className={s.text}>{piecesOf(voice.words).map((p, i) => (p.unsure ? <span key={i} className={s.unsure} title="Not heard for sure">{p.text}<sup>?</sup></span> : p.text))}</p> : null}
      {state ? <span className={s.state}>{state}</span> : null}
    </div>
  )
}
