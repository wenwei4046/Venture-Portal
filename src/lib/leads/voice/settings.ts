// Lead View › Settings › Voice notes (2027-01-02, mig 20270109100000): what the page is handed (`lead_voice`) and what it sends back. Pure.

import type { VoiceWords } from './for-ai'

/** One of the latest voices, to be listened to beside its words. */
export interface HeardVoice extends VoiceWords { id: number; contactId: string; name: string; brand: string; out: boolean; at: string; path: string; seconds: number | null }
export interface VoiceSettings {
  on: boolean
  dayRm: number
  monthRm: number
  rmPerUsd: number
  ownWords: string
  olderOn: boolean
  /** Why ElevenLabs takes none at the moment. */
  trouble: '' | 'key' | 'credits' | 'down'
  spentDay: number
  spentMonth: number
  waiting: number
  /** Written down, and not deleted at ElevenLabs yet. */
  undeleted: number
  /** Voices nobody asked for yet: from before this was switched on. */
  older: number
  latest: HeardVoice[]
}
/** A voice's words put right (`lead_voice_correct`). `ownWords`: our list, where a word went onto it. */
export interface Corrected extends VoiceWords { ownWords?: string }
/** What changed, alone. `older`: every voice there is, please. */
export type VoiceChange = Partial<Pick<VoiceSettings, 'on' | 'dayRm' | 'monthRm' | 'rmPerUsd' | 'ownWords'>> & { older?: true }

/** Why none is being written down right now; '': all is well. */
export function standsStill(v: Pick<VoiceSettings, 'on' | 'trouble' | 'spentDay' | 'dayRm' | 'spentMonth' | 'monthRm' | 'waiting'>): string {
  if (!v.on) return ''
  if (v.trouble === 'key') return 'ElevenLabs refuses the key'
  if (v.trouble === 'credits') return 'ElevenLabs’ credits are used up'
  if (v.trouble === 'down') return 'ElevenLabs is not answering'
  // A voice is not begun with what is left when it could come to more: a few sen short of the limit it stands still.
  if (v.waiting > 0 && v.spentMonth >= v.monthRm - 0.05) return 'This month’s limit is reached'
  if (v.waiting > 0 && v.spentDay >= v.dayRm - 0.05) return 'Today’s limit is reached'
  return ''
}
/** An amount as it is typed; null: not one. */
export const amountOf = (typed: string): number | null => (/^\d{1,5}(?:\.\d{1,3})?$/.test(typed.trim()) ? Number(typed.trim()) : null)
