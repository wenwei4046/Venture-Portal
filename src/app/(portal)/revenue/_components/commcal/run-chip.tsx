import { Chip, type ChipTone } from '@/components/hrv/kit'

/** A month's run, as a word on a wash. */
export function runChip(run: { status: string } | null) {
  if (!run) return <Chip tone="run">not computed</Chip>
  const tone: ChipTone = run.status === 'computed' ? 'runOn' : run.status === 'applied' || run.status === 'locked' ? 'ledger' : run.status === 'draft' ? 'alert' : 'run'
  return <Chip tone={tone}>{run.status}</Chip>
}
