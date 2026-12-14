import { ArrowUpFromLine, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { blankLine, LinesEditor, type LineDraft } from '@/components/LinesEditor'
import { PartyPicker } from '@/components/Pickers'
import { Button, ButtonLink, Card, Chip, Dot, Empty, Field, Input, List, Page, Row, Section, StickyActions, Textarea } from '@/components/ui'
import { materialName, useBooks } from '@/lib/data'
import { newRow, remove, saveMany } from '@/lib/db'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { Sale, SaleLine, SaleLinePrice } from '@/lib/model'
import { useSession } from '@/lib/session'
import { Line } from './Inward'

const live = <T extends { deleted_at: string | null }>(xs: T[]) => xs.filter((x) => !x.deleted_at)

export function OutwardList() {
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const sales = live(b.data.sales).sort((a, c) => c.date.localeCompare(a.date) || c.created_at.localeCompare(a.created_at))
  const byDate = new Map<string, Sale[]>()
  for (const s of sales) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s])
  const linesOf = (id: string) => live(b.data.sale_lines).filter((l) => l.sale_id === id)
  const kgOf = (id: string) => linesOf(id).reduce((a, l) => a + Number(l.weight_kg), 0)

  return (
    <Page title={t('outward')} action={<ButtonLink to="/outward/new">{t('add')}</ButtonLink>}>
      {sales.length === 0 ? (
        <div className="mt-4">
          <Empty title={t('noSales')} action={<ButtonLink to="/outward/new">{t('newSale')}</ButtonLink>} />
        </div>
      ) : (
        [...byDate.entries()].map(([d, list]) => (
          <Section
            key={d}
            title={f.dateLong(d, lang)}
            aside={
              <span className="text-sm text-steel num">
                {f.weight(
                  list.reduce((a, s) => a + kgOf(s.id), 0),
                  lang,
                )}
              </span>
            }
          >
            <List>
              {list.map((s) => {
                const results = linesOf(s.id).map((l) => b.ledger.saleLines.get(l.id))
                const value = results.every((r) => r?.value != null) ? results.reduce((a, r) => a + r!.value!, 0) : null
                const profit = results.every((r) => r?.profit != null) ? results.reduce((a, r) => a + r!.profit!, 0) : null
                return (
                  <Row
                    key={s.id}
                    to={`/outward/${s.id}`}
                    left={
                      <Dot tone="out">
                        <ArrowUpFromLine className="size-5" />
                      </Dot>
                    }
                    title={b.partyById.get(s.party_id)?.name ?? '—'}
                    sub={
                      <span className="flex items-center gap-1.5">
                        <span className="truncate">
                          {[...new Set(linesOf(s.id).map((l) => materialName(b.materialById.get(l.material_id), lang)))].join(', ')}
                        </span>
                        {canSeeMoney && value == null && <Chip tone="loss">{t('noRate')}</Chip>}
                      </span>
                    }
                    right={f.weight(kgOf(s.id), lang)}
                    rightSub={
                      canSeeMoney && value != null ? (
                        <span>
                          {f.inr(value, lang)}
                          {profit != null && (
                            <span className={profit < 0 ? 'text-loss' : 'text-in'}>
                              {' '}
                              · {profit >= 0 ? '+' : ''}
                              {f.inr(profit, lang)}
                            </span>
                          )}
                        </span>
                      ) : (
                        (s.vehicle_no ?? undefined)
                      )
                    }
                  />
                )
              })}
            </List>
          </Section>
        ))
      )}
    </Page>
  )
}

export function OutwardForm() {
  const { id } = useParams()
  const editing = !!id
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const nav = useNavigate()
  const existing = id ? b.data.sales.find((s) => s.id === id) : undefined

  const [ready, setReady] = useState(!editing)
  const [date, setDate] = useState(f.today())
  const [partyId, setPartyId] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [lines, setLines] = useState<LineDraft[]>([blankLine()])
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!editing || ready || !existing || b.loading) return
    setDate(existing.date)
    setPartyId(existing.party_id)
    setVehicle(existing.vehicle_no ?? '')
    setNotes(existing.notes ?? '')
    const ls = live(b.data.sale_lines).filter((l) => l.sale_id === existing.id)
    if (ls.length)
      setLines(
        ls.map((l) => ({
          id: l.id,
          materialId: l.material_id,
          kg: String(l.weight_kg),
          rate: String(live(b.data.sale_line_prices).find((p) => p.sale_line_id === l.id)?.rate_per_kg ?? ''),
        })),
      )
    setReady(true)
  }, [editing, ready, existing, b.loading, b.data])

  // Stock available for this sale: current stock plus what this sale already took (when editing).
  const availableFor = (materialId: string) => {
    const s = b.ledger.stock.get(materialId)?.stockKg ?? 0
    const mine = existing
      ? live(b.data.sale_lines)
          .filter((l) => l.sale_id === existing.id && l.material_id === materialId)
          .reduce((a, l) => a + Number(l.weight_kg), 0)
      : 0
    return s + mine
  }

  async function submit() {
    setError(null)
    if (!partyId) return setError(`${t('buyer')}: ${t('required')}`)
    const filled = lines.filter((l) => l.materialId)
    if (!filled.length || filled.some((l) => !((f.parseNum(l.kg) ?? 0) > 0))) return setError(`${t('weightKg')}: ${t('required')}`)
    setBusy(true)
    const sale: Sale = {
      ...(existing ?? newRow<Sale>({ date, party_id: partyId, vehicle_no: null, notes: null })),
      date,
      party_id: partyId,
      vehicle_no: vehicle.trim().toUpperCase() || null,
      notes: notes.trim() || null,
    }
    const rows = filled.map((l) => {
      const prev = b.data.sale_lines.find((x) => x.id === l.id)
      return {
        draft: l,
        row: {
          ...(prev ?? newRow<SaleLine>({ id: l.id, sale_id: sale.id, material_id: '', weight_kg: 0 })),
          sale_id: sale.id,
          material_id: l.materialId,
          weight_kg: f.parseNum(l.kg)!,
        },
      }
    })
    const keep = new Set(rows.map((r) => r.row.id))
    const gone = live(b.data.sale_lines)
      .filter((l) => l.sale_id === sale.id && !keep.has(l.id))
      .map((l) => l.id)
    if (gone.length) await remove('sale_lines', gone)
    await saveMany({
      sales: [sale],
      sale_lines: rows.map((r) => r.row),
      ...(canSeeMoney
        ? {
            sale_line_prices: rows
              .filter((r) => f.parseNum(r.draft.rate) != null)
              .map((r) => ({
                ...(b.data.sale_line_prices.find((p) => p.sale_line_id === r.row.id) ??
                  newRow<SaleLinePrice>({ id: r.row.id, sale_line_id: r.row.id, rate_per_kg: 0 })),
                rate_per_kg: f.parseNum(r.draft.rate)!,
                deleted_at: null,
              })),
          }
        : {}),
    })
    nav(`/outward/${sale.id}`, { replace: true })
  }

  const total = lines.reduce((a, l) => a + (f.parseNum(l.kg) ?? 0) * (f.parseNum(l.rate) ?? 0), 0)

  return (
    <Page title={editing ? t('edit') : t('newSale')} back>
      <div className="space-y-5 pt-2">
        <div className="grid grid-cols-[1fr_1.4fr] gap-3">
          <Field label={t('date')}>{(fid) => <Input id={fid} type="date" value={date} max={f.today()} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label={t('vehicleNo')}>
            {(fid) => <Input id={fid} placeholder="MH 12 AB 1234" value={vehicle} onChange={(e) => setVehicle(e.target.value)} />}
          </Field>
        </div>
        <Field label={t('buyer')}>{(fid) => <PartyPicker id={fid} books={b} kind="buyer" value={partyId} onChange={setPartyId} />}</Field>

        <LinesEditor
          books={b}
          lines={lines}
          onChange={setLines}
          showRate={canSeeMoney}
          materialHint={(m) => `${f.weight(availableFor(m), lang)} ${t('available')}`}
          warn={(l) => {
            const kgv = f.parseNum(l.kg)
            if (!l.materialId || kgv == null) return null
            const sameMaterial = lines.filter((x) => x.materialId === l.materialId).reduce((a, x) => a + (f.parseNum(x.kg) ?? 0), 0)
            const avail = availableFor(l.materialId)
            return sameMaterial > avail + 0.5 ? `${t('overStock')}: ${f.kg(avail, lang)} ${t('available')}` : null
          }}
        />

        {canSeeMoney && total > 0 && (
          <div className="flex items-baseline justify-between rounded-xl bg-well px-4 py-3">
            <span className="text-sm text-steel">{t('saleValue')}</span>
            <span className="font-display text-2xl font-bold num">{f.inr(total, lang)}</span>
          </div>
        )}

        <Field label={`${t('notes')} (${t('optional')})`}>{(fid) => <Textarea id={fid} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        {error && <p className="rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{error}</p>}
      </div>
      <StickyActions>
        <Button block onClick={submit} disabled={busy}>
          {busy ? t('saving') : t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

export function OutwardDetail() {
  const { id } = useParams()
  const { t, lang } = useT()
  const { canSeeMoney, isManager } = useSession()
  const b = useBooks()
  const nav = useNavigate()
  const sale = b.data.sales.find((s) => s.id === id && !s.deleted_at)
  if (!sale)
    return (
      <Page title={t('outward')} back="/outward">
        {!b.loading && <Empty title={t('noSales')} />}
      </Page>
    )

  const lines = live(b.data.sale_lines).filter((l) => l.sale_id === sale.id)
  const results = lines.map((l) => b.ledger.saleLines.get(l.id))
  const value = results.every((r) => r?.value != null) ? results.reduce((a, r) => a + r!.value!, 0) : null
  const cost = results.every((r) => r?.costAtSale != null) ? results.reduce((a, r) => a + r!.costAtSale!, 0) : null
  const profit = value != null && cost != null ? value - cost : null

  async function del() {
    if (!confirm(t('deleteConfirm'))) return
    const ids = lines.map((l) => l.id)
    await remove('sale_lines', ids)
    await remove(
      'sale_line_prices',
      live(b.data.sale_line_prices)
        .filter((p) => ids.includes(p.sale_line_id))
        .map((p) => p.id),
    )
    await remove('sales', [sale!.id])
    nav('/outward', { replace: true })
  }

  return (
    <Page
      title={b.partyById.get(sale.party_id)?.name ?? t('outward')}
      back="/outward"
      action={
        <ButtonLink to={`/outward/${sale.id}/edit`} variant="ghost">
          <Pencil className="size-4" /> {t('edit')}
        </ButtonLink>
      }
    >
      <p className="px-1 text-steel">
        {f.dateLong(sale.date, lang)}
        {sale.vehicle_no ? ` · ${sale.vehicle_no}` : ''}
      </p>
      <Section title={t('materials')}>
        <List>
          {lines.map((l) => {
            const r = b.ledger.saleLines.get(l.id)
            return (
              <Row
                key={l.id}
                title={materialName(b.materialById.get(l.material_id), lang)}
                sub={canSeeMoney ? (r?.rate != null ? f.rate(r.rate, lang) : t('noRate')) : undefined}
                right={f.kg(Number(l.weight_kg), lang)}
                rightSub={canSeeMoney && r?.value != null ? f.inr(r.value, lang) : undefined}
              />
            )
          })}
        </List>
      </Section>

      {canSeeMoney && (
        <Section title={t('saleValue')}>
          <Card className="divide-y divide-line">
            <Line label={t('saleValue')} value={f.inr(value, lang)} />
            <Line label={t('costOfGoods')} value={f.inr(cost, lang)} />
            <div className="flex items-baseline justify-between px-4 py-3">
              <span className="text-sm text-steel">{t('profit')}</span>
              <span className={`font-display text-xl font-bold num ${profit != null && profit < 0 ? 'text-loss' : 'text-in'}`}>{f.inr(profit, lang)}</span>
            </div>
          </Card>
        </Section>
      )}

      {sale.notes && (
        <Section title={t('notes')}>
          <Card className="p-4 text-sm">{sale.notes}</Card>
        </Section>
      )}

      {isManager && (
        <div className="mt-8">
          <Button variant="danger" block onClick={del}>
            <Trash2 className="size-4" /> {t('delete')}
          </Button>
        </div>
      )}
    </Page>
  )
}
