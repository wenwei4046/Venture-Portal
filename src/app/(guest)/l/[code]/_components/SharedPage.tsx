import type { CSSProperties } from 'react'
import { Icon } from '@/components/mkt/frame/icons'
import { MARKS, wordOf } from '@/components/mkt/frame/marks'
import { MARKETING_NAME } from '@/lib/company'
import { files as howMany, linkHost, shareEnds, sizeLabel } from '@/lib/marketing/library'
import { sharedBrandHref, sharedFileHref, sharedGroups, type SharedFile, type SharedPage as Page } from '@/lib/marketing/share'
import { inlineSafe } from '@/lib/storage/names'
import s from './shared.module.css'

// A Library share link's page, /l/<code> (⑥-3): the brand (its background or its colour, its logo, its name), what was
// shared — a file, or a folder's files with those of the folders in it — each shown in place where a browser can, and saved
// when the link allows. The handoff draws only the list that makes the link; this page is the portal's.

export default function SharedPage({ code, page }: { code: string; page: Page | null }) {
  if (!page) {
    return (
      <div className={`mkt-pic ${s.root}`}>
        <main className={s.main}>
          <div className={s.closed}>
            <div className={s.closedIcon}><Icon name="link" /></div>
            <h1 className={s.title}>This link is closed</h1>
          </div>
        </main>
      </div>
    )
  }

  const { sub } = page
  const logo = sub.logo ? sharedBrandHref(code, 'avatar') : MARKS[sub.code]?.src
  const one = page.kind === 'file' ? page.files[0] ?? null : null

  return (
    <div className={`mkt-pic ${s.root}`}>
      <main className={s.main}>
        <header className={s.banner} style={{ '--c': sub.dot } as CSSProperties} data-cover={sub.cover ? '' : undefined}>
          {sub.cover ? <img className={s.cover} src={sharedBrandHref(code, 'banner')} alt="" style={{ objectPosition: `50% ${sub.at}%` }} /> : null}
          <span className={s.avatar} aria-hidden="true">{logo ? <img src={logo} alt="" /> : wordOf(sub)}</span>
          <div className={`${s.brandName} ${s.ellipsis}`}>{sub.name}</div>
        </header>

        <div className={s.head}>
          <Icon name={page.kind === 'folder' ? 'dir' : 'note'} />
          <h1 className={`${s.title} ${s.ellipsis}`}>{page.name}</h1>
        </div>
        <div className={s.meta}>
          <span>{page.kind === 'folder' ? howMany(page.files.length) : page.folder}</span>
          <span aria-hidden="true">·</span>
          <span>{shareEnds(page.expires)}</span>
          {!page.download ? <span className={s.chip}>View only</span> : null}
        </div>

        {one ? (
          <section className={s.single}>
            <Preview code={code} f={one} large download={page.download} />
            <div className={s.singleFoot}>
              <span className={s.mono}>{one.url ? linkHost(one.url) : `${one.ext} · ${sizeLabel(one.size)}`}</span>
              <span className={s.grow} />
              {one.url ? <a className={s.primary} href={one.url} target="_blank" rel="noreferrer">Open</a> : page.download ? <a className={s.primary} href={sharedFileHref(code, one.id, 'download')}>Download</a> : null}
            </div>
          </section>
        ) : page.files.length ? (
          sharedGroups(page.files).map(g => (
            <section key={g.in}>
              {g.in ? <h2 className={s.inside}>{g.in}</h2> : null}
              <div className={s.grid}>
                {g.files.map(f => (
                  <div key={f.id} className={s.tile}>
                    <Preview code={code} f={f} download={page.download} />
                    <div className={s.tileBody}>
                      <div className={`${s.tileName} ${s.ellipsis}`} title={f.name}>{f.name}</div>
                      <div className={s.tileFoot}>
                        <span className={s.mono}>{f.url ? linkHost(f.url) : sizeLabel(f.size)}</span>
                        <span className={s.grow} />
                        {f.url ? <a className={s.link} href={f.url} target="_blank" rel="noreferrer" aria-label={`Open ${f.name}`}>Open</a>
                          : page.download ? <a className={s.link} href={sharedFileHref(code, f.id, 'download')} aria-label={`Download ${f.name}`}>Download</a> : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div className={s.empty}>Nothing here yet</div>
        )}
        <footer className={s.foot}>{MARKETING_NAME}</footer>
      </main>
    </div>
  )
}

/** A file shown in place where a browser can — a picture, a video, a PDF opened — else its small picture, or its kind boxed.
 * In a folder a picture is its small one: the original waits for the press. */
function Preview({ code, f, large, download }: { code: string; f: SharedFile; large?: boolean; download: boolean }) {
  const src = sharedFileHref(code, f.id)
  const small = f.pic ? sharedFileHref(code, f.id, 'small') : null
  const cls = `${s.thumb}${large ? ` ${s.thumbLarge}` : ''}`
  const out = (href: string, inner: React.ReactNode) => <a className={cls} href={href} target="_blank" rel="noreferrer">{inner}</a>
  const box = small ? <img src={small} alt={f.name} loading="lazy" /> : <span className={s.ext}>{f.url ? 'LINK' : f.ext}</span>
  if (f.url) return out(f.url, box)
  if (f.mime.startsWith('image/') && inlineSafe(f.mime)) return out(src, <img src={large ? src : small ?? src} alt={f.name} loading="lazy" />)
  if (f.mime.startsWith('video/')) return <div className={`${cls} ${s.thumbVideo}`}><video src={src} poster={small ?? undefined} controls preload={small ? 'none' : 'metadata'} controlsList={download ? undefined : 'nodownload'} /></div>
  // A PDF (or plain text) opens in place; anything else is only ever saved.
  return inlineSafe(f.mime) ? out(src, box) : <div className={cls}>{box}</div>
}
