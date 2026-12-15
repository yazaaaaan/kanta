import { ExternalLink, Gavel, Newspaper, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Card, List, Page, Section, Segmented } from '@/components/ui'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'

export type Topic = 'market' | 'tenders' | 'policy'
export type NewsItem = { title: string; source: string; url: string; at: string }

/** Headlines for one topic: the last copy shows at once (and offline), fresh ones replace it. */
export function useNews(topic: Topic) {
  const key = `kanta:news:${topic}`
  const [items, setItems] = useState<NewsItem[] | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as NewsItem[] | null
    } catch {
      return null
    }
  })
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    try {
      setItems(JSON.parse(localStorage.getItem(key) ?? 'null') as NewsItem[] | null)
    } catch {
      setItems(null)
    }
    fetch(`/.netlify/functions/news?topic=${topic}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ items: NewsItem[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!live) return
        setItems(d.items)
        localStorage.setItem(key, JSON.stringify(d.items))
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [key, topic])
  return { items, failed }
}

export function NewsRow({ item }: { item: NewsItem }) {
  const { lang } = useT()
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 px-4 py-3.5 active:bg-well lg:hover:bg-well">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-3 font-medium leading-snug">{item.title}</span>
        <span className="mt-1 block truncate text-xs text-steel">{[item.source, f.timeAgo(item.at, lang)].filter(Boolean).join(' · ')}</span>
      </span>
      <ExternalLink className="mt-1 size-4 shrink-0 text-steel" />
    </a>
  )
}

// Official places where scrap is put up for sale. Opening them is the buyer's own step.
const PORTALS = [
  { name: 'MSTC e-Auction', note: 'mstcecommerce.com', url: 'https://www.mstcecommerce.com' },
  { name: 'IREPS (Railways)', note: 'ireps.gov.in', url: 'https://www.ireps.gov.in' },
  { name: 'GeM Forward Auction', note: 'gem.gov.in', url: 'https://gem.gov.in' },
  { name: 'CPP Portal (eProcure)', note: 'eprocure.gov.in', url: 'https://eprocure.gov.in' },
]

export function News() {
  const { t } = useT()
  const [topic, setTopic] = useState<Topic>(() => (sessionStorage.getItem('kanta:news-topic') as Topic | null) ?? 'market')
  useEffect(() => sessionStorage.setItem('kanta:news-topic', topic), [topic])
  const { items, failed } = useNews(topic)

  return (
    <Page title={t('marketNews')}>
      <div className="mt-2">
        <Segmented
          value={topic}
          onChange={setTopic}
          options={[
            { value: 'market', label: t('newsMarket') },
            { value: 'tenders', label: t('newsTenders') },
            { value: 'policy', label: t('newsPolicy') },
          ]}
        />
      </div>

      {failed && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-well px-4 py-3 text-sm text-steel">
          <WifiOff className="size-4 shrink-0" /> {items?.length ? t('newsOldCopy') : t('newsUnavailable')}
        </p>
      )}

      <Section title={t(topic === 'market' ? 'newsMarketTitle' : topic === 'tenders' ? 'newsTendersTitle' : 'newsPolicyTitle')}>
        {!items ? (
          <List>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="px-4 py-4">
                <div className="h-4 w-11/12 animate-pulse rounded bg-well" />
                <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-well" />
              </div>
            ))}
          </List>
        ) : items.length ? (
          <List>
            {items.map((it) => (
              <NewsRow key={it.url} item={it} />
            ))}
          </List>
        ) : (
          <Card className="p-5 text-center text-sm text-steel">{t('newsNone')}</Card>
        )}
      </Section>

      {topic === 'tenders' && (
        <Section title={t('auctionPortals')}>
          <p className="-mt-1 mb-3 px-1 text-sm text-steel">{t('auctionPortalsHint')}</p>
          <div className="grid grid-cols-2 gap-3">
            {PORTALS.map((p) => (
              <a
                key={p.url}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-20 flex-col justify-between rounded-2xl border border-line bg-card p-3.5 active:bg-well lg:hover:bg-well"
              >
                <Gavel className="size-5 text-brand" />
                <span>
                  <span className="block font-semibold leading-tight">{p.name}</span>
                  <span className="block truncate text-xs text-steel">{p.note}</span>
                </span>
              </a>
            ))}
          </div>
        </Section>
      )}

      <p className="mt-6 px-1 text-xs text-steel">{t('newsSourceNote')}</p>
    </Page>
  )
}

/** The newest few market headlines, for Home. */
export function NewsTeaser() {
  const { t } = useT()
  const { items } = useNews('market')
  if (!items?.length) return null
  return (
    <Section
      title={t('inTheMarket')}
      aside={
        <Link to="/news" className="flex items-center gap-1 text-sm font-semibold text-brand">
          <Newspaper className="size-4" /> {t('allNews')}
        </Link>
      }
    >
      <List>
        {items.slice(0, 3).map((it) => (
          <NewsRow key={it.url} item={it} />
        ))}
      </List>
    </Section>
  )
}
