import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useUnseen, type ActivityItem } from '@/lib/activity'
import { useT } from '@/lib/i18n'

/**
 * While the app is open: when someone else's new entry arrives, a banner slides down from the top
 * ("Ramesh · Inward · Sharma Traders"). Tap opens the entry; it leaves by itself after 6 seconds.
 * Entries that were already waiting when the app opened go to the bell, not to a banner.
 */
export function ActivityToast() {
  const { t } = useT()
  const nav = useNavigate()
  const loc = useLocation()
  const unseen = useUnseen()
  const known = useRef<Set<string> | null>(null)
  const [shown, setShown] = useState<{ item: ActivityItem; more: number } | null>(null)

  useEffect(() => {
    const keys = unseen.map((i) => i.key)
    if (!known.current) {
      known.current = new Set(keys)
      return
    }
    const arrived = unseen.filter((i) => !known.current!.has(i.key))
    keys.forEach((k) => known.current!.add(k))
    if (!arrived.length || loc.pathname === '/activity' || document.visibilityState !== 'visible') return
    setShown({ item: arrived[0]!, more: arrived.length - 1 })
  }, [unseen, loc.pathname])

  useEffect(() => {
    if (!shown) return
    const id = setTimeout(() => setShown(null), 6000)
    return () => clearTimeout(id)
  }, [shown])

  if (!shown) return null
  const { item, more } = shown
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 lg:left-64 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div
        role="status"
        className="toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-panel py-3 pl-4 pr-2 text-on-panel shadow-lg"
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          onClick={() => {
            setShown(null)
            nav(more > 0 ? '/activity' : item.to)
          }}
        >
          <Bell className="size-5 shrink-0 text-brass" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{item.title}</span>
            <span className="block truncate text-xs text-on-panel/70">
              {[item.sub, `${t('addedBy')} ${item.by}`, more > 0 && `+${more}`].filter(Boolean).join(' · ')}
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-label={t('cancel')}
          onClick={() => setShown(null)}
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-on-panel/70 active:bg-on-panel/10"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}
