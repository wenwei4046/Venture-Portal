'use client'

import { useEffect } from 'react'
import { WATCH_IS_SET, WATCH_MARK } from '@/lib/watch/config'
import { holdInstallPrompt, markInstalled } from './install-store'

/**
 * Mounted once in the root layout. Registers `/sw.js` (production only — a
 * service worker in `next dev` fights hot reload) and parks the browser's
 * install prompt for whichever install button asks for it.
 *
 * A phone that carries the outage alerts (watch/, 2027-01-01) tells the watch it
 * is still itself, whichever view the app opens in — for every other phone one
 * look at its own storage, and for nobody anything to wait on.
 */
export default function PwaRegister() {
  useEffect(() => {
    window.addEventListener('beforeinstallprompt', holdInstallPrompt)
    window.addEventListener('appinstalled', markInstalled)

    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // No service worker only means no offline page; the portal still works.
      })
    }

    const hello = setTimeout(() => {
      try {
        if (WATCH_IS_SET && window.localStorage.getItem(WATCH_MARK)) void import('./watch-phone').then((m) => m.watchPhone()).catch(() => undefined)
      } catch {
        // No storage to look in: not one of its phones.
      }
    }, 4000)

    return () => {
      clearTimeout(hello)
      window.removeEventListener('beforeinstallprompt', holdInstallPrompt)
      window.removeEventListener('appinstalled', markInstalled)
    }
  }, [])

  return null
}
