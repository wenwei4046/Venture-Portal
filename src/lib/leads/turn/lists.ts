// Lead View › AI Agent › Tools (2027-01-02, mig 20270102150000): what the database keeps of the AI's replies, as the page reads it.

import type { Part } from './versions'

/** US$ used today and this month, by Malaysia's clock, and where it stops. `stop`: the limit already reached. */
/** `exam`: what exams cost in all, of every brand; it stops them and nothing else. */
export interface Spend { day: number; month: number; learn: number; exam?: number; max: { day: number; month: number; learn: number; exam?: number }; stop: 'day' | 'month' | null }
/** What customers asked and the system does not have. */
export interface GapRow { id: number; what: string; about: string; times: number; firstAt: string; lastAt: string }
/** One state of the rules, the lessons, the look-ups or the model, with how its replies ended in the last 90 days. */
export interface VersionRow { id: number; part: Part; no: number; at: string; by: string; turns: number; handed: number; stopped: number }
/** `ends`: the last 30 days' replies by why a person took over ('' where nobody did). */
export interface Lists { gaps: GapRow[]; versions: VersionRow[]; ends: Record<string, number> }

export const usd = (n: number) => `US$${n < 0.1 && n > 0 ? n.toFixed(3) : n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
