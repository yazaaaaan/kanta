import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Bell, ChevronRight, Menu } from 'lucide-react'
import { Link } from 'react-router'
import { ButtonLink, Card, Dot, Empty, List, Row, Section } from '@/components/ui'
import { SyncPill } from '@/components/Shell'
import { openMenu } from '@/components/ui'
import { Logo } from '@/components/Logo'
import { NewsTeaser } from './News'
import { useRollingNumber } from '@/lib/motion'
import { useUnseen } from '@/lib/activity'
import { loadVendorValue, netKg } from '@/lib/calc'
import { materialName, useBooks } from '@/lib/data'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import { useSession } from '@/lib/session'

export function Home() {
  const { t, lang } = useT()
  const { me, canSeeMoney } = useSession()
  const b = useBooks()
  const day = f.today()
  const month = f.monthKey(day)
  const loads = b.data.loads.filter((l) => !l.deleted_at)
  const sales = b.data.sales.filter((s) => !s.deleted_at)

  const stockKg = [...b.ledger.stock.values()].reduce((a, s) => a + Math.max(0, s.stockKg), 0)
  const stockRows = [...b.ledger.stock.values()].filter((s) => s.stockKg > 0)
  // Only show a value when every material in stock has a cost; a partial sum would understate it.
  const stockValue = stockRows.every((s) => s.value != null) ? stockRows.reduce((a, s) => a + s.value!, 0) : null
  const inToday = loads.filter((l) => l.date === day).reduce((a, l) => a + netKg(l), 0)
  const saleIdsToday = new Set(sales.filter((s) => s.date === day).map((s) => s.id))
  const outToday = b.data.sale_lines.filter((l) => !l.deleted_at && saleIdsToday.has(l.sale_id)).reduce((a, l) => a + Number(l.weight_kg), 0)

  const monthSales = [...b.ledger.saleLines.values()].filter((s) => f.monthKey(s.date) === month)
  const salesMonth = monthSales.reduce((a, s) => a + (s.value ?? 0), 0)
  const profitMonth = monthSales.reduce((a, s) => a + (s.profit ?? 0), 0)
  const purchasesMonth = loads.filter((l) => f.monthKey(l.date) === month).reduce((a, l) => a + (loadVendorValue(l, b.data) ?? 0), 0)

  const low = b.materials.filter((m) => b.ledger.stock.get(m.id)?.low)
  const unpriced = b.ledger.unpricedInwardLines + b.ledger.unpricedSaleLines

  const recent = [
    ...loads.map((l) => ({
      kind: 'in' as const,
      id: l.id,
      date: l.date,
      at: l.created_at,
      party: l.party_id,
      kg: netKg(l),
      mixed: l.kind === 'mixed' && !l.sorted_at,
    })),
    ...sales.map((s) => ({
      kind: 'out' as const,
      id: s.id,
      date: s.date,
      at: s.created_at,
      party: s.party_id,
      kg: b.data.sale_lines.filter((l) => l.sale_id === s.id && !l.deleted_at).reduce((a, l) => a + Number(l.weight_kg), 0),
      mixed: false,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at))
    .slice(0, 6)

  const shownKg = useRollingNumber('home-stock', stockKg)
  const hour = new Date().getHours()
  const greet = t(hour < 12 ? 'goodMorning' : hour < 17 ? 'goodAfternoon' : 'goodEvening')

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-28 lg:max-w-6xl lg:px-10 lg:pb-16">
      <header className="flex items-center justify-between pt-5 safe-top">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={t('more')}
            onClick={openMenu}
            className="-ml-2 flex size-10 items-center justify-center rounded-full active:bg-well lg:hidden"
          >
            <Menu className="size-5" />
          </button>
          <span className="lg:invisible">
            <Logo />
          </span>
        </div>
        <div className="flex items-center gap-1">
          <SyncPill />
          <ActivityBell />
        </div>
      </header>

      <div className="enter lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div>
          <p className="mt-6 text-steel">
            {greet}, {me?.name.split(' ')[0]}
          </p>
          <p className="text-sm text-steel">{f.dateLong(day, lang)}</p>

          {/* The readout: how much is in the godown right now. */}
          <Link
            to="/stock"
            className="relative mt-4 block overflow-hidden rounded-3xl bg-panel p-5 text-on-panel transition-transform duration-150 active:scale-[0.99]"
          >
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-on-panel/60">{t('inGodown')}</p>
            <p className="mt-2 font-display text-[3.25rem] font-extrabold leading-none tracking-tight num">
              {f.tons(shownKg, lang)}
              <span className="ml-1.5 text-2xl font-semibold text-brass">t</span>
            </p>
            <div className="mt-4 flex items-end justify-between gap-4 text-sm">
              {canSeeMoney ? (
                <span className="text-on-panel/70">
                  {t('value')} <span className="num font-semibold text-on-panel">{stockValue == null ? t('noRate') : f.inr(stockValue, lang)}</span>
                </span>
              ) : (
                <span className="text-on-panel/70">
                  {b.materials.length} {t('materials').toLowerCase()}
                </span>
              )}
              {b.ledger.toSort.loads.length > 0 && (
                <span className="rounded-full bg-brass px-2.5 py-1 text-xs font-semibold text-on-accent num">
                  {t('toSort')}: {f.weight(b.ledger.toSort.kg, lang)}
                </span>
              )}
            </div>
          </Link>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Stat label={t('inwardToday')} value={f.weight(inToday, lang)} tone="in" />
            <Stat label={t('outwardToday')} value={f.weight(outToday, lang)} tone="out" />
          </div>

          {canSeeMoney && (
            <Section
              title={t('thisMonth')}
              aside={
                <Link to="/growth" className="flex items-center gap-0.5 text-sm font-semibold text-brand">
                  {t('seeGrowth')} <ChevronRight className="size-4" />
                </Link>
              }
            >
              <Card className="grid grid-cols-3 divide-x divide-line">
                <Money label={t('purchases')} value={f.inr(purchasesMonth, lang)} />
                <Money label={t('salesWord')} value={f.inr(salesMonth, lang)} />
                <Money label={t('profit')} value={f.inr(profitMonth, lang)} tone={profitMonth < 0 ? 'loss' : profitMonth > 0 ? 'in' : undefined} />
              </Card>
            </Section>
          )}

          {canSeeMoney && unpriced > 0 && (
            <Link
              to="/inward?filter=unpriced"
              className="mt-3 flex items-center gap-3 rounded-2xl border border-brand/25 bg-brand-soft px-4 py-3 text-brand-deep"
            >
              <AlertTriangle className="size-5 shrink-0" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-semibold num">{unpriced}</span> {t('needsRate').toLowerCase()}. {t('needsRateHint')}
              </span>
              <ChevronRight className="size-4 shrink-0" />
            </Link>
          )}
        </div>
        <div className="lg:pt-[4.25rem]">
          {low.length > 0 && (
            <Section title={t('lowStock')}>
              <List>
                {low.map((m) => (
                  <Row
                    key={m.id}
                    to={`/stock/${m.id}`}
                    title={materialName(m, lang)}
                    right={<span className="text-loss">{f.weight(b.ledger.stock.get(m.id)!.stockKg, lang)}</span>}
                  />
                ))}
              </List>
            </Section>
          )}

          <Section title={t('recent')}>
            {recent.length ? (
              <List>
                {recent.map((r) => (
                  <Row
                    key={r.id}
                    to={r.kind === 'in' ? `/inward/${r.id}` : `/outward/${r.id}`}
                    left={<Dot tone={r.kind}>{r.kind === 'in' ? <ArrowDownToLine className="size-5" /> : <ArrowUpFromLine className="size-5" />}</Dot>}
                    title={b.partyById.get(r.party)?.name ?? '—'}
                    sub={`${f.date(r.date, lang)} · ${r.kind === 'in' ? t('inward') : t('outward')}${r.mixed ? ` · ${t('waitingSort')}` : ''}`}
                    right={f.weight(r.kg, lang)}
                  />
                ))}
              </List>
            ) : (
              <Empty title={t('nothingYet')} hint={t('firstLoadHint')} action={<ButtonLink to="/inward/new">{t('newInward')}</ButtonLink>} />
            )}
          </Section>
          <NewsTeaser />
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone: 'in' | 'out' }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-steel">{label}</p>
      <p className={`mt-1 font-display text-2xl font-bold num ${tone === 'in' ? 'text-in' : 'text-brand'}`}>{value}</p>
    </Card>
  )
}

function Money({ label, value, tone }: { label: string; value: string; tone?: 'in' | 'loss' }) {
  return (
    <div className="px-3 py-3.5">
      <p className="text-xs text-steel">{label}</p>
      <p className={`mt-1 truncate font-semibold num ${tone === 'in' ? 'text-in' : tone === 'loss' ? 'text-loss' : ''}`}>{value}</p>
    </div>
  )
}

/** Bell with the number of entries other people added that I have not seen. */
function ActivityBell() {
  const { t } = useT()
  const unseen = useUnseen().length
  return (
    <Link to="/activity" aria-label={t('openActivity')} className="relative flex size-10 items-center justify-center rounded-full active:bg-well">
      <Bell className="size-5" />
      {unseen > 0 && (
        <span
          key={unseen}
          className="enter absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-loss px-1 text-[11px] font-bold leading-none text-on-accent num"
        >
          {unseen > 99 ? '99+' : unseen}
        </span>
      )}
    </Link>
  )
}
