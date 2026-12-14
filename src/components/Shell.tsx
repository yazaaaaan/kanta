import { ArrowDownToLine, ArrowUpFromLine, Boxes, Home, IndianRupee, Menu, Plus, Tag, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useT, type Key } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { useSyncStatus } from '@/lib/sync'
import { cx } from './ui'

const TABS: { to: string; label: Key; icon: typeof Home; end?: boolean }[] = [
  { to: '/', label: 'home', icon: Home, end: true },
  { to: '/inward', label: 'inward', icon: ArrowDownToLine },
  { to: '/stock', label: 'stock', icon: Boxes },
  { to: '/outward', label: 'outward', icon: ArrowUpFromLine },
  { to: '/more', label: 'more', icon: Menu },
]

/** Hide the tab bar on entry forms so the save button has the bottom of the screen. */
const isForm = (path: string) => /\/(new|edit|sort|pay|correct)(\/|$)/.test(path) || /\/rates\/.+/.test(path)

export function Shell() {
  const { t } = useT()
  const { canSeeMoney } = useSession()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [loc.pathname])
  const form = isForm(loc.pathname)
  // The + button lives on the five main tabs only, so it never covers a detail screen's figures.
  const isTab = TABS.some((tab) => tab.to === loc.pathname)

  return (
    <div className="min-h-dvh">
      <Outlet />

      {!form && (
        <>
          {isTab && (
            <button
              type="button"
              aria-label={t('add')}
              onClick={() => setOpen(true)}
              className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-[max(1rem,calc(50vw-17rem))] z-30 flex size-14 items-center justify-center rounded-2xl bg-rust text-white shadow-[0_10px_24px_-8px_color-mix(in_oklab,var(--color-rust)_60%,transparent)] transition-transform active:scale-95 motion-reduce:transition-none"
            >
              <Plus className="size-7" strokeWidth={2.25} />
            </button>
          )}

          <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur safe-bottom">
            <div className="mx-auto grid max-w-xl grid-cols-5">
              {TABS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cx('flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-ink' : 'text-steel')
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={cx('flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive && 'bg-well')}>
                        <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} />
                      </span>
                      {t(label)}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </nav>
        </>
      )}

      {open && (
        <div className="fixed inset-0 z-40 flex items-end bg-ink/30" onClick={() => setOpen(false)}>
          <div
            className="mx-auto w-full max-w-xl rounded-t-3xl bg-paper p-4 pb-6 safe-bottom"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="font-display text-lg font-bold">{t('add')}</p>
              <button
                type="button"
                aria-label={t('cancel')}
                onClick={() => setOpen(false)}
                className="flex size-10 items-center justify-center rounded-full active:bg-well"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <QuickAction to="/inward/new" icon={ArrowDownToLine} label={t('newInward')} tone="in" />
              <QuickAction to="/outward/new" icon={ArrowUpFromLine} label={t('newSale')} tone="out" />
              {canSeeMoney && <QuickAction to="/parties/pay" icon={IndianRupee} label={t('newPayment')} />}
              {canSeeMoney && <QuickAction to="/rates" icon={Tag} label={t('setRate')} />}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function QuickAction({ to, icon: Icon, label, tone }: { to: string; icon: typeof Home; label: string; tone?: 'in' | 'out' }) {
  return (
    <Link to={to} className="flex min-h-24 flex-col justify-between rounded-2xl border border-line bg-card p-4 active:bg-well">
      <Icon className={cx('size-6', tone === 'in' ? 'text-in' : tone === 'out' ? 'text-rust' : 'text-ink')} />
      <span className="font-semibold leading-tight">{label}</span>
    </Link>
  )
}

/** Small status pill: is everything saved to the cloud? */
export function SyncPill() {
  const s = useSyncStatus()
  const { t } = useT()
  const map = {
    local: { label: t('localOnly'), dot: 'bg-steel' },
    offline: { label: t('offline'), dot: 'bg-rust' },
    syncing: { label: t('syncing'), dot: 'bg-rust animate-pulse' },
    synced: { label: t('synced'), dot: 'bg-in' },
    error: { label: t('syncError'), dot: 'bg-loss' },
  }[s.state]
  return (
    <Link to="/settings" className="flex items-center gap-1.5 rounded-full bg-well px-2.5 py-1 text-xs text-steel">
      <span className={cx('size-1.5 rounded-full', map.dot)} />
      {map.label}
      {s.state !== 'local' && s.pending > 0 && <span className="num">· {s.pending}</span>}
    </Link>
  )
}
