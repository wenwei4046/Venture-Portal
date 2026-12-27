import { useMemo, useRef } from 'react'

/** No answer is no refusal: it may have gone. */
export const NO_ANSWER = 'No answer. It may have gone: look at the list before you press again.'

/** A reason typed for requests that were refused: there again when their window is opened again, until it is sent (2026-12-27). */
export function useKeptWords() {
  const held = useRef<{ ids: readonly string[]; words: string } | null>(null)
  return useMemo(
    () => ({
      of: (ids: readonly string[]) => (held.current && ids.some((id) => held.current!.ids.includes(id)) ? held.current.words : ''),
      keep: (ids: readonly string[], words: string) => {
        held.current = { ids, words }
      },
      sent: () => {
        held.current = null
      },
    }),
    [],
  )
}
