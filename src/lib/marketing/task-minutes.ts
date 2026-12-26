import { unsignedOf, type MinutesDoc } from './project'
import type { TaskPicMinutes } from './task'

// A task written with meeting minutes (②a-3, mig 20261025221000), and the PIC approving them (②a-4, mig 20261025231000 —
// "要等（同产品项目）": the work waits for their approval): where they stand, as the task's page says it. New Task makes none
// since it is one window (2026-12-27); the tasks that have them keep them.

/** "Kelvin (PIC)"; two — "Kelvin or Hana (PIC)", or "Kelvin and Hana (PIC)" when both sign off. */
export function picWho(pm: Pick<TaskPicMinutes, 'pic' | 'pic2'>, both = false): string {
  const one = pm.pic.trim()
  const two = pm.pic2.trim()
  if (!one || !two) return one || two ? `${one || two} (PIC)` : 'the PIC'
  return `${one} ${both ? 'and' : 'or'} ${two} (PIC)`
}

/** A task's minutes as its page says where they stand: complete, whom they wait for to sign — and, the PIC approving them
 * (②a-4), whom they wait for there, the changes asked, the approval, the work started before it. */
export function minutesState(doc: MinutesDoc, nameOf: (id: string) => string, pm: TaskPicMinutes | null = null): { label: string; done: boolean; red?: boolean } {
  if (pm) {
    const both = !!doc.template.rules.picAll && !!pm.pic2.trim()
    if (pm.reply?.decision === 'approved' && doc.status === 'completed') {
      return { label: `Approved by ${pm.reply.name || 'the PIC'} via link${doc.locked ? ' · locked' : ''}`, done: true }
    }
    if (pm.override && pm.status !== 'minutes' && pm.status !== 'waiting_pic' && pm.status !== 'changes') return { label: 'Started before PIC approval', done: false }
    if (pm.status === 'changes') return { label: `Changes requested by ${pm.reply?.name || pm.pic || 'the PIC'} (PIC)`, done: false, red: true }
    if (pm.status === 'waiting_pic') {
      const one = pm.ok?.['1'], two = pm.ok?.['2']
      if (both && one && !two) return { label: `Waiting for ${pm.pic2} (PIC) · ${one.name || pm.pic} approved`, done: false }
      if (both && two && !one) return { label: `Waiting for ${pm.pic || 'the PIC'} (PIC) · ${two.name || pm.pic2} approved`, done: false }
      return { label: `Waiting for ${picWho(pm, both)}`, done: false }
    }
  }
  if (doc.status === 'completed') return { label: doc.locked ? 'Complete · locked' : 'Complete', done: true }
  const wait = unsignedOf(doc)
  return wait.length ? { label: `Waiting for ${wait.map(nameOf).join(', ')} to sign`, done: false } : { label: pm ? 'Not sent to the PIC yet' : 'Draft', done: false }
}
