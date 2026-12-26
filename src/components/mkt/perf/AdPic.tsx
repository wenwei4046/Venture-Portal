import type { FeedAd } from '@/lib/marketing/ads-feed'
import { Shot } from './parts'
import s from './ads.module.css'

/** An ad's picture (Marketing View v2, Performance › Ads): a film with its sign, a carousel with a dot a picture. */
export default function AdPic({ ad }: { ad: FeedAd }) {
  const film = ad.kind === 'video' ? <i className={s.play} aria-hidden="true" /> : null
  const pages = ad.kind === 'deck' ? <span className={s.pages} aria-hidden="true">{Array.from({ length: Math.min(10, ad.slides || 3) }, (_, i) => <i key={i} />)}</span> : null
  return <Shot src={ad.photo} icon={film ? 'video' : 'photo'} className={s.pic} over={film ?? pages} />
}
