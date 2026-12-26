'use client'

import type { ComponentProps } from 'react'
import { useMenu } from '../frame/Drop'
import See from '../frame/See'
import { useTalk } from './hands'
import { Pins } from './Marks'

/** A photo opened large, with the comments on it, each on its spot; a right click there begins another. One still on its way to
 * the page has no name there yet: the browser's own list. */
export default function SeeTalk(props: Omit<ComponentProps<typeof See>, 'over' | 'hands'>) {
  const talk = useTalk()
  const hands = useMenu((el, at) => (el.closest('[data-part]') && el.closest('img, video') ? talk.menu(el, at, null) : null), { words: true })
  return <See {...props} hands={hands} over={x => (x.part ? <Pins part={x.part} fit="contain" /> : null)} />
}
