/** Markup that is already safe: what `html` made. Everything else put into a page is text, and is written as text. */
export class Html {
  constructor(readonly markup: string) {}
}

const text = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const put = (v: unknown): string =>
  v instanceof Html ? v.markup : Array.isArray(v) ? v.map(put).join('') : v === null || v === undefined || v === false ? '' : text(v)

export const html = (parts: TemplateStringsArray, ...values: unknown[]) =>
  new Html(parts.reduce((page, part, i) => page + part + (i < values.length ? put(values[i]) : ''), ''))
