import type { DropItem } from './Drop'

// Cut and paste for a page's own list on a field one writes in (useMenu's `fields`): that list stands in the place of the browser's, so it does what that one did. The
// browser itself changes the words, so its Undo knows of it and the page hears it as typing.

type Field = HTMLInputElement | HTMLTextAreaElement

export function typedLines(field: Field, say: (words: string) => void): DropItem[] {
  const [from, end] = [field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length]
  const back = () => {
    field.focus({ preventScroll: true })
    field.setSelectionRange(from, end)
  }
  const words = field.value.slice(from, end)
  return [
    ...(words ? [{ name: 'Cut', icon: 'x' as const, do: () => void navigator.clipboard.writeText(words).then(() => { back(); document.execCommand('delete') }, () => say('Press Ctrl+X to cut')) }] : []),
    { name: 'Paste', icon: 'note' as const, do: () => void navigator.clipboard.readText().then(v => { back(); if (v) document.execCommand('insertText', false, v) }, () => say('Press Ctrl+V to paste')) },
  ]
}
