// Growth: how the business is doing month by month.
//   Owners and admins: purchases vs sales, profit, and stock.
//   Staff: stock only (they never see money).
// Charts are plain SVG. Tap a month to read its numbers; the table below holds every value.

import { useMemo, useState, type ReactNode } from 'react'
import { Card, Empty, Page, Section, Segmented, cx } from '@/components/ui'
import { growth, type MonthGrowth } from '@/lib/calc'
import { materialName, useBooks } from '@/lib/data'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import { useSession } from '@/lib/session'

type Range = '6' | '12'

const W = 340
const H = 180
const PAD = { top: 12, right: 4, bottom: 24, left: 44 }
const plotW = W - PAD.left - PAD.right
const plotH = H - PAD.top - PAD.bottom

/** 0, a round step, ... covering [min, max]. */
function ticks(min: number, max: number, count = 4) {
  const span = Math.max(max - Math.min(0, min), 1)
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const lo = Math.min(0, Math.floor(min / step) * step)
  const hi = Math.max(step, Math.ceil(max / step) * step)
  const out: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

/** Column path: 4px rounded data-end, square at the baseline (works for negative columns too). */
function column(x: number, w: number, y0: number, y1: number) {
  const r = Math.min(4, w / 2, Math.abs(y1 - y0))
  if (y1 <= y0) {
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`
  }
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`
}

function Frame({
  rows,
  yTicks,
  yFmt,
  sel,
  onSel,
  label,
  children,
}: {
  rows: MonthGrowth[]
  yTicks: number[]
  yFmt: (n: number) => string
  sel: number
  onSel: (i: number) => void
  label: string
  children: (scale: { x: (i: number) => number; band: number; y: (v: number) => number }) => ReactNode
}) {
  const { lang } = useT()
  const lo = yTicks[0]!
  const hi = yTicks[yTicks.length - 1]!
  const band = plotW / rows.length
  const x = (i: number) => PAD.left + i * band
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH
  const many = rows.length > 6
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none" role="img" aria-label={label}>
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className={v === 0 ? 'stroke-steel/60' : 'stroke-line'} strokeWidth={1} />
          <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-steel text-[10px] tabular-nums">
            {yFmt(v)}
          </text>
        </g>
      ))}
      {rows.map((r, i) => (
        <rect key={`s${r.month}`} x={x(i) + 1} y={PAD.top} width={band - 2} height={plotH} rx={6} className={i === sel ? 'fill-well' : 'fill-transparent'} />
      ))}
      {children({ x, band, y })}
      {rows.map((r, i) =>
        !many || i % 2 === (rows.length - 1) % 2 ? (
          <text
            key={`m${r.month}`}
            x={x(i) + band / 2}
            y={H - 6}
            textAnchor="middle"
            className={cx('text-[10px]', i === sel ? 'fill-ink font-semibold' : 'fill-steel')}
          >
            {f.monthShort(r.month, lang)}
          </text>
        ) : null,
      )}
      {/* Hit targets: the whole month band, bigger than any mark. */}
      {rows.map((r, i) => (
        <rect
          key={`h${r.month}`}
          x={x(i)}
          y={0}
          width={band}
          height={H}
          fill="transparent"
          role="button"
          tabIndex={0}
          aria-label={f.monthShort(r.month, lang, true)}
          aria-pressed={i === sel}
          className="cursor-pointer outline-none"
          onClick={() => onSel(i)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') onSel(Math.max(0, i - 1))
            if (e.key === 'ArrowRight') onSel(Math.min(rows.length - 1, i + 1))
          }}
        />
      ))}
    </svg>
  )
}

function Key({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-steel">
      <span className={cx('size-2.5 rounded-[3px]', swatch)} />
      {label}
    </span>
  )
}

function Readout({ items }: { items: { label: string; value: string; swatch?: string; tone?: 'in' | 'loss' }[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-xs text-steel">
            {it.swatch && <span className={cx('size-2 shrink-0 rounded-[2px]', it.swatch)} />}
            {it.label}
          </p>
          <p className={cx('mt-0.5 truncate font-display text-lg font-bold', it.tone === 'in' && 'text-in', it.tone === 'loss' && 'text-loss')}>{it.value}</p>
        </div>
      ))}
    </div>
  )
}

function change(now: number, before: number) {
  if (!before) return null
  return Math.round(((now - before) / Math.abs(before)) * 100)
}

export function Growth() {
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const [range, setRange] = useState<Range>('6')
  const rows = useMemo(() => growth(b.data, f.today(), Number(range), b.ledger), [b.data, b.ledger, range])
  const [selRaw, setSel] = useState<number | null>(null)
  const sel = Math.min(selRaw ?? rows.length - 1, rows.length - 1)
  const cur = rows[sel]!
  const prev = rows[sel - 1]

  const hasMoney = rows.some((r) => r.sales || r.purchases)
  const hasStock = rows.some((r) => r.stockKg || r.inKg || r.outKg)
  const monthLabel = f.monthShort(cur.month, lang, true)

  const moneyTicks = ticks(0, Math.max(...rows.flatMap((r) => [r.sales, r.purchases])))
  const profitTicks = ticks(Math.min(0, ...rows.map((r) => r.profit)), Math.max(0, ...rows.map((r) => r.profit)), 3)
  const stockTicks = ticks(0, Math.max(...rows.map((r) => r.stockKg)))
  const tonFmt = (v: number) => (v >= 1000 || v === 0 ? `${f.tons(v, lang).replace(/\.00$/, '')}t` : `${v}kg`)

  const byMaterial = [...b.ledger.stock.values()].filter((s) => s.stockKg > 0).sort((a, z) => z.stockKg - a.stockKg)
  const top = byMaterial.slice(0, 6)
  const restKg = byMaterial.slice(6).reduce((a, s) => a + s.stockKg, 0)
  const maxMat = Math.max(1, ...byMaterial.map((s) => s.stockKg))
  const salesChange = change(cur.sales, prev?.sales ?? 0)

  return (
    <Page title={t('growth')} back="/more">
      <div className="enter mt-2">
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: '6', label: t('last6Months') },
            { value: '12', label: t('last12Months') },
          ]}
        />
      </div>

      {canSeeMoney && (
        <Section title={t('moneyGrowth')}>
          {hasMoney ? (
            <Card className="enter p-4">
              <p className="text-sm text-steel">{monthLabel}</p>
              <div className="mt-2">
                <Readout
                  items={[
                    { label: t('salesWord'), value: f.inr(cur.sales, lang), swatch: 'bg-brand' },
                    { label: t('purchases'), value: f.inr(cur.purchases, lang), swatch: 'bg-chart-buy' },
                    { label: t('profit'), value: f.inr(cur.profit, lang), tone: cur.profit > 0 ? 'in' : cur.profit < 0 ? 'loss' : undefined },
                  ]}
                />
                {salesChange != null && (
                  <p className="mt-2 text-xs text-steel">
                    <span className={cx('font-semibold', salesChange > 0 ? 'text-in' : salesChange < 0 ? 'text-loss' : '')}>
                      {salesChange > 0 ? '▲' : salesChange < 0 ? '▼' : ''} {Math.abs(salesChange)}%
                    </span>{' '}
                    {t('salesVsLastMonth')}
                  </p>
                )}
              </div>
              <div className="mt-4">
                <Frame rows={rows} yTicks={moneyTicks} yFmt={(v) => f.inrShort(v, lang)} sel={sel} onSel={setSel} label={t('moneyGrowth')}>
                  {({ x, band, y }) => {
                    const w = Math.min(12, (band - 10) / 2)
                    return rows.map((r, i) => {
                      const cx0 = x(i) + band / 2
                      return (
                        <g key={r.month} className="chart-in">
                          {r.purchases > 0 && <path d={column(cx0 - w - 1, w, y(0), y(r.purchases))} className="fill-chart-buy" />}
                          {r.sales > 0 && <path d={column(cx0 + 1, w, y(0), y(r.sales))} className="fill-brand" />}
                        </g>
                      )
                    })
                  }}
                </Frame>
                <div className="mt-2 flex gap-4 px-1">
                  <Key swatch="bg-brand" label={t('salesWord')} />
                  <Key swatch="bg-chart-buy" label={t('purchases')} />
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <p className="text-sm font-medium">{t('profitByMonth')}</p>
                <p className="text-xs text-steel">{t('profitByMonthHint')}</p>
                <div className="mt-3">
                  <Frame rows={rows} yTicks={profitTicks} yFmt={(v) => f.inrShort(v, lang)} sel={sel} onSel={setSel} label={t('profitByMonth')}>
                    {({ x, band, y }) => {
                      const w = Math.min(20, band - 12)
                      return rows.map((r, i) =>
                        r.profit ? (
                          <path key={r.month} d={column(x(i) + (band - w) / 2, w, y(0), y(r.profit))} className={r.profit > 0 ? 'fill-in' : 'fill-loss'} />
                        ) : null,
                      )
                    }}
                  </Frame>
                </div>
              </div>
            </Card>
          ) : (
            <Empty title={t('noMoneyYet')} hint={t('noMoneyYetHint')} />
          )}
        </Section>
      )}

      <Section title={t('inventoryGrowth')}>
        {hasStock ? (
          <Card className="enter p-4">
            <p className="text-sm text-steel">{monthLabel}</p>
            <div className="mt-2">
              <Readout
                items={[
                  { label: t('stockAtMonthEnd'), value: f.weight(cur.stockKg, lang), swatch: 'bg-brand' },
                  { label: t('cameIn'), value: f.weight(cur.inKg, lang) },
                  { label: t('wentOut'), value: f.weight(cur.outKg, lang) },
                ]}
              />
            </div>
            <div className="mt-4">
              <Frame rows={rows} yTicks={stockTicks} yFmt={tonFmt} sel={sel} onSel={setSel} label={t('inventoryGrowth')}>
                {({ x, band, y }) => {
                  const pts = rows.map((r, i) => [x(i) + band / 2, y(r.stockKg)] as const)
                  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')
                  const area = `${line} L${pts[pts.length - 1]![0]},${y(0)} L${pts[0]![0]},${y(0)} Z`
                  const [sx, sy] = pts[sel]!
                  return (
                    <g>
                      <path d={area} className="fill-brand/10" />
                      <path d={line} className="stroke-brand" fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                      <line x1={sx} x2={sx} y1={PAD.top} y2={y(0)} className="stroke-steel/50" strokeWidth={1} />
                      <circle cx={sx} cy={sy} r={5} className="fill-brand stroke-card" strokeWidth={2} />
                    </g>
                  )
                }}
              </Frame>
            </div>

            {top.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="text-sm font-medium">{t('stockByMaterialNow')}</p>
                <ul className="mt-3 space-y-3">
                  {top.map((s) => (
                    <li key={s.materialId}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate">
                          {materialName(
                            b.materials.find((m) => m.id === s.materialId),
                            lang,
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums text-steel">{f.weight(s.stockKg, lang)}</span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-brand-soft">
                        <div className="grow-x h-2 rounded-full bg-brand" style={{ width: `${Math.max(2, (s.stockKg / maxMat) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                  {restKg > 0 && (
                    <li className="flex justify-between text-sm text-steel">
                      <span>{t('otherMaterials')}</span>
                      <span className="tabular-nums">{f.weight(restKg, lang)}</span>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </Card>
        ) : (
          <Empty title={t('noStockYet')} hint={t('noStockYetHint')} />
        )}
      </Section>

      {(hasStock || (canSeeMoney && hasMoney)) && (
        <Section title={t('allNumbers')}>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-max text-right text-sm tabular-nums">
              <thead>
                <tr className="border-b border-line text-xs text-steel">
                  <th className="px-3 py-2 text-left font-medium">{t('month')}</th>
                  {canSeeMoney && <th className="px-3 py-2 font-medium">{t('salesWord')}</th>}
                  {canSeeMoney && <th className="px-3 py-2 font-medium">{t('purchases')}</th>}
                  {canSeeMoney && <th className="px-3 py-2 font-medium">{t('profit')}</th>}
                  <th className="px-3 py-2 font-medium">{t('stockAtMonthEnd')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...rows].reverse().map((r) => (
                  <tr key={r.month}>
                    <td className="px-3 py-2 text-left">{f.monthShort(r.month, lang, true)}</td>
                    {canSeeMoney && <td className="px-3 py-2">{f.inr(r.sales, lang)}</td>}
                    {canSeeMoney && <td className="px-3 py-2">{f.inr(r.purchases, lang)}</td>}
                    {canSeeMoney && <td className={cx('px-3 py-2', r.profit > 0 && 'text-in', r.profit < 0 && 'text-loss')}>{f.inr(r.profit, lang)}</td>}
                    <td className="px-3 py-2">{f.weight(r.stockKg, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {canSeeMoney && <p className="mt-2 px-1 text-xs text-steel">{t('growthNote')}</p>}
        </Section>
      )}
    </Page>
  )
}
