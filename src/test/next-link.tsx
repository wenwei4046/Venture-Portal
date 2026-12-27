import { startTransition, useState, type ReactNode } from 'react'

/** A page with a link beside it that moves as Next's do: the router keeps where one is in a state it sets inside a transition
 * (next/dist/client/components/app-router-instance.js › dispatchAction). What holds transitions back holds it back. */
export function WithLink({ to, children }: { to: string; children: ReactNode }) {
  const [at, go] = useState('here')
  return (
    <>
      <button type="button" onClick={() => startTransition(() => go(to))}>Another page</button>
      <p aria-label="Address">{at}</p>
      {children}
    </>
  )
}
