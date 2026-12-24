'use client'

import { createContext } from 'react'

/** Whether the Working Buddies stand where this page is drawn: not in another view's shell (shell/MktPage.tsx), where nothing would open their settings. */
export const BuddiesHere = createContext(true)
