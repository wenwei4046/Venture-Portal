'use client'

import { useRef, type ReactNode } from 'react'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import { takes } from './photo'
import s from './story.module.css'

// The tile that takes photos (note 15): pressed, from this computer or out of the Library (note 14); while they go up it says so.

export default function AddPhotos({ label, films = false, tablets, busy, onFiles, onLibrary, className = '', children }: {
  /** "photos or videos": what it adds. */
  label: string
  /** Videos too. */
  films?: boolean
  /** They go on the POS's tablets. */
  tablets: boolean
  busy: boolean
  onFiles: (files: File[]) => void
  onLibrary: () => void
  className?: string
  children?: ReactNode
}) {
  const { choose } = useDrop()
  const disk = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button" className={`${s.shot} ${s.shotAdd} ${className}`} title={busy ? 'On its way' : `Add ${label}`} aria-label={`Add ${label}`} aria-haspopup="menu" data-busy={busy || undefined}
        onClick={e => choose(e, { label: `Add ${label}`, items: [{ name: 'Upload', icon: 'upload', do: () => disk.current?.click() }, { name: 'Library', icon: 'lib', do: onLibrary }] })}
      >
        <Icon name={busy ? 'repeat' : children ? 'camera' : 'plus'} />
        {children}
      </button>
      <input
        ref={disk} type="file" hidden accept={takes(films, tablets)} multiple aria-label={`Upload ${label}`}
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files) }}
      />
    </>
  )
}
