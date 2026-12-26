'use client'

import type { ReactNode } from 'react'
import { Icon } from '../frame/icons'
import s from './story.module.css'

// The tile that takes photos (note 15): pressed, it asks this computer for them; while they go up it says so.

export default function AddPhotos({ label, films, busy, onFiles, className = '', children }: { label: string; /** Videos too. */ films?: boolean; busy: boolean; onFiles: (files: File[]) => void; className?: string; children?: ReactNode }) {
  return (
    <label className={`${s.shot} ${s.shotAdd} ${className}`} title={busy ? 'On its way' : 'Upload'} data-busy={busy || undefined}>
      <Icon name={busy ? 'repeat' : children ? 'camera' : 'plus'} />
      {children}
      <input
        type="file" accept={films ? 'image/*,video/*' : 'image/*'} multiple aria-label={label}
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files) }}
      />
    </label>
  )
}
