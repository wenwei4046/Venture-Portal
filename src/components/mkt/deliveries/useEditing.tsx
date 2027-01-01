'use client'

import { useState, type ReactNode } from 'react'
import type { DeliveryPhoto } from '@/lib/marketing/deliveries'
import { fileRoute } from '@/lib/storage/browser'
import type { Tell } from '../campaign/useTell'
import EditPhoto, { type Draft } from './EditPhoto'
import { standsAs, type Deliveries } from './useDeliveries'

const at = (path: string | null) => fileRoute('marketing', path ?? '')

/** *Edit* on a driver's photo, wherever it stands: what opens it, and its window. Closed with something not kept, that is said, and leads back to it as it was left. */
export function useEditing(edit: Deliveries['edit'], tell: Tell): { open: (photo: DeliveryPhoto, name: string) => void; window: ReactNode } {
  const [on, setOn] = useState<{ photo: DeliveryPhoto; name: string; left: Draft | null } | null>(null)
  return {
    open: (photo, name) => setOn({ photo, name, left: null }),
    window: on ? (
      <EditPhoto
        now={at(standsAs(on.photo))} own={on.photo.edit && on.photo.path ? at(on.photo.path) : undefined} name={on.name} left={on.left}
        onDone={async pic => {
          const no = await edit(on.photo, pic)
          if (!no) setOn(null)
          return no
        }}
        onClose={left => {
          setOn(null)
          if (left) tell('The photo is not changed', () => setOn({ ...on, left }), 'Go on')
        }}
      />
    ) : null,
  }
}
