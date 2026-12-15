import { ArrowDownToLine, ArrowUpFromLine, Boxes, Home, IndianRupee, Menu, PackagePlus, Plus, Tag, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useT, type Key } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { useSyncStatus } from '@/lib/sync'
import { reducedMotion } from '@/lib/motion'
import { touchPush } from '@/lib/push'
import { cloudEnabled } from '@/lib/supabase'
import { ActivityToast } from './ActivityToast'
import { Sidebar } from './Sidebar'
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
  const { canSeeMoney, isManager } = useSession()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  // Phone drawer with the full menu (on a laptop the same menu is always on the left).
  const [menu, setMenu] = useState(false)
  const [menuClosing, setMenuClosing] = useState(false)
  const closeMenu = () => (reducedMotion() ? setMenu(false) : setMenuClosing(true))
  useEffect(() => {
    setOpen(false)
    setClosing(false)
    setMenu(false)
    setMenuClosing(false)
  }, [loc.pathname])
  useEffect(() => {
    const show = () => {
      setMenuClosing(false)
      setMenu(true)
    }
    addEventListener('kanta:menu', show)
    return () => removeEventListener('kanta:menu', show)
  }, [])
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeMenu()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [menu])
  const openAdd = () => {
    setMenu(false)
    setClosing(false)
    setOpen(true)
  }
  // The sheet leaves with its own animation; the state flips when that animation ends.
  const close = () => (reducedMotion() ? setOpen(false) : setClosing(true))
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])

  // Which tab the sliding pill sits under (-1 on screens that are not a tab).
  const tabIndex = TABS.findIndex((tab) => (tab.end ? loc.pathname === tab.to : loc.pathname === tab.to || loc.pathname.startsWith(tab.to + '/')))
  // The pill is placed without a slide on first show, then slides between tabs.
  const pillReady = useRef(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => (pillReady.current = true))
    return () => cancelAnimationFrame(id)
  }, [])
  const form = isForm(loc.pathname)
  // Refresh this device's alert subscription once per app start (browsers can rotate it).
  useEffect(() => {
    if (cloudEnabled) void touchPush()
  }, [])
  // The + button lives on the five main tabs only, so it never covers a detail screen's figures.
  const isTab = TABS.some((tab) => tab.to === loc.pathname)

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar onAdd={openAdd} />
      </aside>
      <Outlet />
      <ActivityToast />

      {menu && (
        <div
          className={cx('drawer-backdrop fixed inset-0 z-40 bg-ink/30 lg:hidden', menuClosing && 'closing')}
          onClick={closeMenu}
          onAnimationEnd={(e) => {
            if (menuClosing && e.target === e.currentTarget) {
              setMenu(false)
              setMenuClosing(false)
            }
          }}
        >
          <div className="drawer h-full w-[82%] max-w-xs shadow-xl" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <Sidebar drawer onAdd={openAdd} onClose={closeMenu} />
          </div>
        </div>
      )}

      {!form && (
        <>
          {isTab && (
            <button
              type="button"
              aria-label={t('add')}
              onClick={openAdd}
              className="lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-[max(1rem,calc(50vw-17rem))] z-30 flex size-14 items-center justify-center rounded-2xl bg-brand text-on-accent shadow-[0_10px_24px_-8px_color-mix(in_oklab,var(--color-brand)_60%,transparent)] transition-transform active:scale-95 motion-reduce:transition-none"
            >
              <Plus className="size-7" strokeWidth={2.25} />
            </button>
          )}

          <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur safe-bottom lg:hidden">
            <div className="relative mx-auto grid max-w-xl grid-cols-5">
              <span
                aria-hidden
                className={cx('pointer-events-none absolute left-0 top-2 flex w-1/5 justify-center', pillReady.current && 'tab-pill')}
                style={{ transform: `translateX(${Math.max(0, tabIndex) * 100}%)`, opacity: tabIndex < 0 ? 0 : 1 }}
              >
                <span className="h-7 w-12 rounded-full bg-brand-soft" />
              </span>
              {TABS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={(e) => {
                    if (to !== '/more') return
                    e.preventDefault()
                    setMenuClosing(false)
                    setMenu(true)
                  }}
                  className={({ isActive }) =>
                    cx(
                      'relative flex min-h-16 flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-medium leading-4 transition-colors duration-200',
                      isActive ? 'text-brand-deep' : 'text-steel',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex h-7 w-12 items-center justify-center">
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
        <div
          className={cx('sheet-backdrop fixed inset-0 z-40 flex items-end bg-ink/30 lg:items-center lg:justify-center lg:p-6', closing && 'closing')}
          onClick={close}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) {
              setOpen(false)
              setClosing(false)
            }
          }}
        >
          <div
            className="sheet mx-auto w-full max-w-xl rounded-t-3xl bg-paper p-4 pb-6 safe-bottom lg:max-w-lg lg:rounded-3xl lg:pb-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="font-display text-lg font-bold">{t('add')}</p>
              <button type="button" aria-label={t('cancel')} onClick={close} className="flex size-10 items-center justify-center rounded-full active:bg-well">
                <X className="size-5" />
              </button>
            </div>
            <div className="stagger grid grid-cols-2 gap-3">
              <QuickAction to="/inward/new" icon={ArrowDownToLine} label={t('newInward')} tone="in" />
              <QuickAction to="/outward/new" icon={ArrowUpFromLine} label={t('newSale')} tone="out" />
              {isManager && <QuickAction to="/stock/add" icon={PackagePlus} label={t('addStock')} tone="in" />}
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
      <Icon className={cx('size-6', tone === 'in' ? 'text-in' : tone === 'out' ? 'text-brand' : 'text-ink')} />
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
    offline: { label: t('offline'), dot: 'bg-brass-deep' },
    syncing: { label: t('syncing'), dot: 'bg-brand animate-pulse' },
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
