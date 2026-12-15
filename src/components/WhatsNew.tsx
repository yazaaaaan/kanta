import { Megaphone, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useT } from '@/lib/i18n'
import { latestRelease, markReleaseSeen, releaseSeen, RELEASES, type Release } from '@/lib/whatsNew'
import { callPlatform, useIsPlatform } from '@/screens/Platform'
import { Button, Card, Page } from './ui'

function Notes({ r }: { r: Release }) {
  const { lang } = useT()
  const items = lang === 'hi' ? r.items_hi : r.items
  return (
    <ul className="mt-3 space-y-2">
      {items.map((it) => (
        <li key={it} className="flex gap-2.5 text-[15px] leading-snug">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  )
}

/** Send the newest notes to every user's phone (platform owner only). */
function SendToEveryone() {
  const { t } = useT()
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [sent, setSent] = useState(0)
  return (
    <div className="mt-4 rounded-xl bg-well p-3">
      <p className="text-sm text-steel">{t('announceHint')}</p>
      <Button
        className="mt-3"
        block
        variant="secondary"
        disabled={state === 'busy' || state === 'done'}
        onClick={async () => {
          setState('busy')
          try {
            const r = await callPlatform<{ sent: number }>({
              action: 'announce',
              release: latestRelease.id,
              title: latestRelease.title,
              body: latestRelease.items.join(' · '),
            })
            setSent(r.sent)
            setState('done')
          } catch {
            setState('error')
          }
        }}
      >
        <Send className="size-4" />
        {state === 'done' ? t('announceSent').replace('{n}', String(sent)) : state === 'error' ? t('tryAgain') : t('announce')}
      </Button>
    </div>
  )
}

/** Shown once after an update, over whatever screen is open. */
export function WhatsNewPopup() {
  const { t, lang } = useT()
  const loc = useLocation()
  const isPlatform = useIsPlatform()
  const [open, setOpen] = useState(() => !releaseSeen())
  useEffect(() => {
    if (loc.pathname === '/whats-new') {
      markReleaseSeen()
      setOpen(false)
    }
  }, [loc.pathname])
  if (!open) return null
  const close = () => {
    markReleaseSeen()
    setOpen(false)
  }
  return (
    <div className="sheet-backdrop fixed inset-0 z-50 flex items-end bg-ink/30 lg:items-center lg:justify-center lg:p-6" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        className="sheet mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-paper p-5 pb-6 safe-bottom lg:max-w-lg lg:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-brand">
          <Megaphone className="size-4" /> {t('whatsNew')}
        </p>
        <p className="mt-2 font-display text-2xl font-bold leading-tight">{lang === 'hi' ? latestRelease.title_hi : latestRelease.title}</p>
        <Notes r={latestRelease} />
        {isPlatform && <SendToEveryone />}
        <Button className="mt-5" block onClick={close}>
          {t('gotIt')}
        </Button>
      </div>
    </div>
  )
}

/** Every release, newest first (where an update alert opens). */
export function WhatsNewScreen() {
  const { t, lang } = useT()
  const isPlatform = useIsPlatform()
  return (
    <Page title={t('whatsNew')}>
      <div className="mt-2 space-y-3">
        {RELEASES.map((r, i) => (
          <Card key={r.id} className="enter p-4">
            <p className="text-xs text-steel num">
              {new Date(r.id.slice(0, 10)).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
            <p className="mt-1 font-display text-lg font-bold leading-tight">{lang === 'hi' ? r.title_hi : r.title}</p>
            <Notes r={r} />
            {i === 0 && isPlatform && <SendToEveryone />}
          </Card>
        ))}
      </div>
    </Page>
  )
}
