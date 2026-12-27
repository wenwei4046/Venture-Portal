'use client'

import { useEffect } from 'react'
import { loginFrom } from '@/lib/login-return'

/** Nobody is signed in: to the sign-in, which leads back to the page that was asked for (lib/login-return.ts). Only the browser knows its whole
 * address — the server draws a layout without it —, so it is the browser that goes. Without a script, the plain sign-in. */
export default function ToLogin() {
  useEffect(() => { window.location.replace(loginFrom(`${window.location.pathname}${window.location.search}${window.location.hash}`)) }, [])
  return <noscript><meta httpEquiv="refresh" content="0;url=/login" /></noscript>
}
