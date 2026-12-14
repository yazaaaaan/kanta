import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, ButtonLink, Card, Dot, Empty, Field, Input, List, NumInput, Page, Row, Section, StickyActions } from '@/components/ui'
import { netKg, sourcesFor } from '@/lib/calc'
import { materialName, useBooks } from '@/lib/data'
import { newRow, save, saveMany } from '@/lib/db'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { Material, StockAdjustment } from '@/lib/model'
import { useSession } from '@/lib/session'

const live = <T extends { deleted_at: string | null }>(xs: T[]) => xs.filter((x) => !x.deleted_at)

/** Common scrap grades, offered once to a new godown. Names can be changed later. */
export const COMMON_MATERIALS: [string, string][] = [
  ['Iron (HMS)', 'लोहा (HMS)'],
  ['Iron (light)', 'हल्का लोहा'],
  ['Steel (SS)', 'स्टील'],
  ['Copper', 'तांबा'],
  ['Brass', 'पीतल'],
  ['Aluminium', 'एल्युमिनियम'],
  ['Plastic', 'प्लास्टिक'],
  ['Cardboard', 'गत्ता'],
  ['Paper', 'रद्दी'],
  ['E-waste', 'ई-कचरा'],
  ['Battery', 'बैटरी'],
]

export async function addCommonMaterials() {
  await save(
    'materials',
    COMMON_MATERIALS.map(([name, name_hi], i) => newRow<Material>({ name, name_hi, low_stock_kg: 0, sort_order: i, active: true })),
  )
}

export function Stock() {
  const { t, lang } = useT()
  const { canSeeMoney, isManager } = useSession()
  const b = useBooks()
  const rows = b.materials
    .map((m) => ({ m, s: b.ledger.stock.get(m.id)! }))
    .filter((r) => r.s && (r.m.active || r.s.stockKg !== 0))
    .sort((a, c) => c.s.stockKg - a.s.stockKg)
  const total = rows.reduce((a, r) => a + Math.max(0, r.s.stockKg), 0)
  const held = rows.filter((r) => r.s.stockKg > 0)
  // A total value only when every material in stock has a cost; a partial sum would understate it.
  const value = held.every((r) => r.s.value != null) ? held.reduce((a, r) => a + r.s.value!, 0) : null
  const max = Math.max(1, ...rows.map((r) => r.s.stockKg))

  return (
    <Page title={t('stockTitle')}>
      {/* Weighbridge readout */}
      <div className="mt-2 rounded-3xl bg-panel p-5 text-on-panel">
        <div className="flex items-start justify-between">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-on-panel/60">{t('totalStock')}</p>
          {canSeeMoney && <p className="text-sm text-on-panel/70 num">{value == null ? t('noRate') : f.inr(value, lang)}</p>}
        </div>
        <p className="mt-2 font-display text-6xl font-extrabold leading-none tracking-tight num">
          {f.tons(total, lang)}
          <span className="ml-2 text-2xl font-semibold text-brass">t</span>
        </p>
        {b.ledger.toSort.loads.length > 0 && (
          <Link to="/inward?filter=sort" className="mt-4 flex items-center justify-between rounded-xl bg-paper/10 px-3 py-2.5 text-sm">
            <span>
              {t('toSort')} · <span className="num">{b.ledger.toSort.loads.length}</span> {t('loadsWaiting')}
            </span>
            <span className="font-semibold num">{f.weight(b.ledger.toSort.kg, lang)}</span>
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="mt-6">
          <Empty title={t('noMaterials')} action={isManager ? <Button onClick={addCommonMaterials}>{t('addCommonMaterials')}</Button> : undefined} />
        </div>
      ) : (
        <Section title={t('materials')}>
          <List>
            {rows.map(({ m, s }) => (
              <Link key={m.id} to={`/stock/${m.id}`} className="block px-4 py-3.5 active:bg-well">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{materialName(m, lang)}</span>
                  <span className={`font-display text-xl font-bold num ${s.low ? 'text-loss' : ''}`}>{f.weight(s.stockKg, lang)}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-well">
                  <div
                    className={`grow-x h-full rounded-full ${s.low ? 'bg-loss' : 'bg-brand'}`}
                    style={{ width: `${Math.max(0, (s.stockKg / max) * 100)}%` }}
                  />
                </div>
                {canSeeMoney && (
                  <div className="mt-1.5 flex justify-between text-xs text-steel num">
                    <span>{s.avgCost != null ? `${t('avgCost')} ${f.rate(s.avgCost, lang)}` : t('noRate')}</span>
                    <span>{f.inr(s.value, lang)}</span>
                  </div>
                )}
                {(() => {
                  const n = sourcesFor(b.data, m.id).length
                  return n > 0 ? (
                    <p className="mt-1.5 flex items-center gap-0.5 text-xs font-medium text-brand">
                      {n === 1 ? t('fromOneVendor') : t('fromVendors').replace('{n}', String(n))} <ChevronRight className="size-3.5" />
                    </p>
                  ) : null
                })()}
              </Link>
            ))}
          </List>
        </Section>
      )}
    </Page>
  )
}

export function MaterialHistory() {
  const { id } = useParams()
  const { t, lang } = useT()
  const { canSeeMoney, isManager } = useSession()
  const b = useBooks()
  const m = b.materialById.get(id ?? '')
  const s = m && b.ledger.stock.get(m.id)
  if (!m || !s)
    return (
      <Page title={t('stock')} back="/stock">
        {null}
      </Page>
    )

  const loadById = new Map(b.data.loads.map((l) => [l.id, l]))
  const saleById = new Map(b.data.sales.map((x) => [x.id, x]))
  type Ev = { key: string; date: string; kind: 'in' | 'out' | 'adj'; kg: number; label: string; to?: string; sub?: string }
  const events: Ev[] = []
  for (const l of live(b.data.load_lines)) {
    if (l.material_id !== m.id) continue
    const load = loadById.get(l.load_id)
    if (!load || load.deleted_at || (load.kind === 'mixed' && !load.sorted_at)) continue
    events.push({
      key: l.id,
      date: load.date,
      kind: 'in',
      kg: Number(l.weight_kg),
      label: b.partyById.get(load.party_id)?.name ?? '—',
      to: `/inward/${load.id}`,
      sub: load.kind === 'mixed' ? t('sorting') : undefined,
    })
  }
  for (const l of live(b.data.sale_lines)) {
    if (l.material_id !== m.id) continue
    const sale = saleById.get(l.sale_id)
    if (!sale || sale.deleted_at) continue
    const r = b.ledger.saleLines.get(l.id)
    events.push({
      key: l.id,
      date: sale.date,
      kind: 'out',
      kg: Number(l.weight_kg),
      label: b.partyById.get(sale.party_id)?.name ?? '—',
      to: `/outward/${sale.id}`,
      sub: canSeeMoney && r?.rate != null ? f.rate(r.rate, lang) : undefined,
    })
  }
  for (const a of live(b.data.stock_adjustments)) {
    if (a.material_id !== m.id) continue
    events.push({ key: a.id, date: a.date, kind: 'adj', kg: Number(a.delta_kg), label: t('correction'), sub: a.reason ?? undefined })
  }
  events.sort((a, c) => c.date.localeCompare(a.date))
  const sources = sourcesFor(b.data, m.id)
  void netKg

  return (
    <Page
      title={materialName(m, lang)}
      back="/stock"
      action={
        isManager ? (
          <ButtonLink to={`/stock/${m.id}/correct`} variant="ghost">
            <SlidersHorizontal className="size-4" /> {t('correction')}
          </ButtonLink>
        ) : undefined
      }
    >
      <Card className="mt-2 p-5">
        <p className="text-sm text-steel">{t('stock')}</p>
        <p className={`font-display text-5xl font-extrabold num ${s.low ? 'text-loss' : ''}`}>{f.weight(s.stockKg, lang)}</p>
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-sm">
          <Small label={t('inTotal')} value={f.weight(s.inKg, lang)} />
          <Small label={t('outTotal')} value={f.weight(s.outKg, lang)} />
          <Small label={t('correction')} value={f.weight(s.adjustKg, lang)} />
        </div>
        {canSeeMoney && (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
            <Small label={t('avgCost')} value={f.rate(s.avgCost, lang)} />
            <Small label={t('value')} value={f.inr(s.value, lang)} />
          </div>
        )}
      </Card>

      {sources.length > 0 && (
        <Section
          title={t('collectedFrom')}
          aside={
            <span className="text-xs text-steel">
              {f.weight(
                sources.reduce((a, x) => a + x.kg, 0),
                lang,
              )}
            </span>
          }
        >
          <Card className="divide-y divide-line">
            {sources.map((v, i) => (
              <Link key={v.partyId} to={`/parties/${v.partyId}`} className="block px-4 py-3 active:bg-well">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{b.partyById.get(v.partyId)?.name ?? '—'}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{f.weight(v.kg, lang)}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-brand-soft">
                  <div className="grow-x h-1.5 rounded-full bg-brand" style={{ width: `${Math.max(2, v.share * 100)}%`, animationDelay: `${i * 60}ms` }} />
                </div>
                <div className="mt-1.5 flex justify-between gap-3 text-xs text-steel">
                  <span>
                    {Math.round(v.share * 100)}% · {v.loads} {v.loads === 1 ? t('loadWord') : t('loadsWord')}
                  </span>
                  {canSeeMoney && <span>{v.avgRate != null ? `${t('avgPaid')} ${f.rate(v.avgRate, lang)}` : t('noRateYet')}</span>}
                </div>
              </Link>
            ))}
          </Card>
          <p className="mt-2 px-1 text-xs text-steel">{t('collectedFromHint')}</p>
        </Section>
      )}

      <Section title={t('history')}>
        {events.length ? (
          <List>
            {events.map((e) => (
              <Row
                key={e.key}
                to={e.to}
                left={
                  <Dot tone={e.kind === 'in' ? 'in' : e.kind === 'out' ? 'out' : 'neutral'}>
                    {e.kind === 'in' ? (
                      <ArrowDownToLine className="size-5" />
                    ) : e.kind === 'out' ? (
                      <ArrowUpFromLine className="size-5" />
                    ) : (
                      <SlidersHorizontal className="size-4" />
                    )}
                  </Dot>
                }
                title={e.label}
                sub={[f.date(e.date, lang), e.sub].filter(Boolean).join(' · ')}
                right={
                  <span className={e.kind === 'in' ? 'text-in' : e.kind === 'out' ? 'text-brand' : ''}>
                    {e.kind === 'out' ? '−' : e.kg >= 0 ? '+' : ''}
                    {f.kg(e.kind === 'out' ? e.kg : e.kg, lang)}
                  </span>
                }
              />
            ))}
          </List>
        ) : (
          <Empty title={t('nothingYet')} />
        )}
      </Section>
    </Page>
  )
}

export function StockCorrection() {
  const { id } = useParams()
  const { t, lang } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const m = b.materialById.get(id ?? '')
  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState('')
  const [date, setDate] = useState(f.today())
  if (!m)
    return (
      <Page title={t('correction')} back>
        {null}
      </Page>
    )
  const d = f.parseNum(delta)
  const current = b.ledger.stock.get(m.id)?.stockKg ?? 0

  return (
    <Page title={`${t('addCorrection')}: ${materialName(m, lang)}`} back>
      <p className="px-1 pt-2 text-sm text-steel">{t('correctionHint')}</p>
      <div className="mt-5 space-y-5">
        <Field label={t('date')}>{(fid) => <Input id={fid} type="date" value={date} max={f.today()} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label={t('difference')} hint={d != null ? `${f.kg(current, lang)} → ${f.kg(current + d, lang)}` : undefined}>
          {(fid) => <NumInput id={fid} inputMode="text" placeholder="-25" unit={t('kgUnit')} value={delta} onChange={(e) => setDelta(e.target.value)} />}
        </Field>
        <Field label={`${t('reason')} (${t('optional')})`}>{(fid) => <Input id={fid} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </div>
      <StickyActions>
        <Button
          block
          disabled={d == null || d === 0}
          onClick={async () => {
            await saveMany({ stock_adjustments: [newRow<StockAdjustment>({ material_id: m.id, date, delta_kg: d!, reason: reason.trim() || null })] })
            nav(`/stock/${m.id}`, { replace: true })
          }}
        >
          {t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-steel">{label}</p>
      <p className="font-medium num">{value}</p>
    </div>
  )
}
