import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Boxes,
  Building2,
  Contact,
  Home,
  Package,
  Plus,
  Settings as Cog,
  Tag,
  TrendingUp,
  Users,
  X,
  Megaphone,
  Newspaper,
} from 'lucide-react'
import { NavLink } from 'react-router'
import { useT, type Key } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { useIsPlatform } from '@/screens/Platform'
import { Logo } from './Logo'
import { SyncPill } from './Shell'
import { cx } from './ui'

type Item = { to: string; label: Key; icon: typeof Home; end?: boolean; show?: boolean }

export { openMenu } from './ui'

/** The app's full menu. Always open on a laptop; on a phone it slides in from the left. */
export function Sidebar({ onAdd, onClose, drawer }: { onAdd: () => void; onClose?: () => void; drawer?: boolean }) {
  const { t } = useT()
  const { me, canSeeMoney, isManager, canManageTeam } = useSession()
  const isPlatform = useIsPlatform()
  const main: Item[] = [
    { to: '/', label: 'home', icon: Home, end: true },
    { to: '/inward', label: 'inward', icon: ArrowDownToLine },
    { to: '/stock', label: 'stock', icon: Boxes },
    { to: '/outward', label: 'outward', icon: ArrowUpFromLine },
  ]
  const business: Item[] = [
    { to: '/growth', label: 'growth', icon: TrendingUp },
    { to: '/news', label: 'marketNews', icon: Newspaper },
    { to: '/activity', label: 'activity', icon: Bell },
    { to: '/parties', label: 'parties', icon: Contact },
    { to: '/rates', label: 'rates', icon: Tag, show: canSeeMoney },
    { to: '/materials', label: 'materials', icon: Package, show: isManager },
    { to: '/team', label: 'team', icon: Users, show: canManageTeam },
    { to: '/platform', label: 'newBusinesses', icon: Building2, show: isPlatform },
    { to: '/whats-new', label: 'whatsNew', icon: Megaphone },
    { to: '/settings', label: 'settings', icon: Cog },
  ]
  const link = ({ to, label, icon: Icon, end }: Item) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      onClick={onClose}
      className={({ isActive }) =>
        cx(
          'flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors duration-150',
          isActive ? 'bg-brand-soft text-brand-deep' : 'text-ink/80 hover:bg-well active:bg-well',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="size-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
          {t(label)}
        </>
      )}
    </NavLink>
  )

  return (
    <div className={cx('flex h-full flex-col bg-paper', drawer ? 'safe-top' : 'border-r border-line')}>
      <div className="flex min-h-16 items-center justify-between px-5">
        <Logo />
        {onClose && (
          <button
            type="button"
            aria-label={t('cancel')}
            onClick={onClose}
            className="-mr-2 flex size-10 items-center justify-center rounded-full active:bg-well"
          >
            <X className="size-5" />
          </button>
        )}
      </div>
      <div className="px-3">
        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-on-accent transition-transform active:scale-[0.98]"
        >
          <Plus className="size-5" strokeWidth={2.25} /> {t('add')}
        </button>
      </div>
      <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {main.map(link)}
        <p className="px-3 pb-1 pt-5 text-xs font-medium uppercase tracking-[0.12em] text-steel">{t('more')}</p>
        {business.filter((i) => i.show !== false).map(link)}
      </nav>
      <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3 safe-bottom">
        <span className="min-w-0 truncate text-sm text-steel">{me?.name}</span>
        <SyncPill />
      </div>
    </div>
  )
}
