import { ArrowDownToLine, Pencil, Scale, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { blankLine, LinesEditor, type LineDraft } from '@/components/LinesEditor'
import { PartyPicker } from '@/components/Pickers'
import {
  Button,
  ButtonLink,
  Card,
  Chip,
  Dot,
  Empty,
  Field,
  Input,
  List,
  NumInput,
  Page,
  Row,
  Section,
  Segmented,
  StickyActions,
  Textarea,
} from '@/components/ui'
import { lineCosts, loadVendorValue, netKg, rateOn } from '@/lib/calc'
import { materialName, useBooks } from '@/lib/data'
import { newRow, nowIso, remove, saveMany } from '@/lib/db'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { Load, LoadKind, LoadLine, LoadLinePrice, LoadPrice } from '@/lib/model'
import { useSession } from '@/lib/session'

const live = <T extends { deleted_at: string | null }>(xs: T[]) => xs.filter((x) => !x.deleted_at)

/* ── List ───────────────────────────────────────────────────────────────── */
export function InwardList() {
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const [params, setParams] = useSearchParams()
  const filter = params.get('filter') ?? 'all'

  const costs = useMemo(() => lineCosts(b.data), [b.data])
  const unpricedLoads = useMemo(() => {
    const ids = new Set<string>()
    for (const l of live(b.data.loads)) if (loadVendorValue(l, b.data) == null) ids.add(l.id)
    return ids
  }, [b.data])

  const loads = live(b.data.loads)
    .filter((l) => (filter === 'sort' ? l.kind === 'mixed' && !l.sorted_at : filter === 'unpriced' ? unpricedLoads.has(l.id) : true))
    .sort((a, c) => c.date.localeCompare(a.date) || c.created_at.localeCompare(a.created_at))

  const byDate = new Map<string, Load[]>()
  for (const l of loads) byDate.set(l.date, [...(byDate.get(l.date) ?? []), l])

  const filters = [
    { value: 'all', label: t('all') },
    { value: 'sort', label: `${t('toSort')} · ${b.ledger.toSort.loads.length}` },
    ...(canSeeMoney ? [{ value: 'unpriced', label: `${t('noRate')} · ${unpricedLoads.size}` }] : []),
  ]
  void costs

  return (
    <Page title={t('inward')} action={<ButtonLink to="/inward/new">{t('add')}</ButtonLink>}>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-1">
        {filters.map((x) => (
          <button
            key={x.value}
            type="button"
            onClick={() => setParams(x.value === 'all' ? {} : { filter: x.value })}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${filter === x.value ? 'bg-ink text-paper' : 'border border-line bg-card text-steel'}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {loads.length === 0 ? (
        <div className="mt-6">
          <Empty title={t('noLoads')} hint={t('firstLoadHint')} action={<ButtonLink to="/inward/new">{t('newInward')}</ButtonLink>} />
        </div>
      ) : (
        [...byDate.entries()].map(([d, list]) => (
          <Section
            key={d}
            title={f.dateLong(d, lang)}
            aside={
              <span className="text-sm text-steel num">
                {f.weight(
                  list.reduce((a, l) => a + netKg(l), 0),
                  lang,
                )}
              </span>
            }
          >
            <List>
              {list.map((l) => {
                const lines = live(b.data.load_lines).filter((x) => x.load_id === l.id)
                const names = [...new Set(lines.map((x) => materialName(b.materialById.get(x.material_id), lang)))].join(', ')
                const waiting = l.kind === 'mixed' && !l.sorted_at
                const value = canSeeMoney ? loadVendorValue(l, b.data) : null
                return (
                  <Row
                    key={l.id}
                    to={`/inward/${l.id}`}
                    left={
                      <Dot tone="in">
                        <ArrowDownToLine className="size-5" />
                      </Dot>
                    }
                    title={b.partyById.get(l.party_id)?.name ?? '—'}
                    sub={
                      <span className="flex items-center gap-1.5">
                        {waiting ? <Chip tone="brand">{t('waitingSort')}</Chip> : <span className="truncate">{names || t('mixedLoad')}</span>}
                        {canSeeMoney && value == null && <Chip tone="loss">{t('noRate')}</Chip>}
                      </span>
                    }
                    right={f.weight(netKg(l), lang)}
                    rightSub={canSeeMoney && value != null ? f.inr(value, lang) : (l.vehicle_no ?? undefined)}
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

/* ── New / edit ─────────────────────────────────────────────────────────── */
export function InwardForm() {
  const { id } = useParams()
  const editing = !!id
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const nav = useNavigate()

  const existing = id ? b.data.loads.find((l) => l.id === id) : undefined
  const [ready, setReady] = useState(!editing)
  const [date, setDate] = useState(f.today())
  const [partyId, setPartyId] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [gross, setGross] = useState('')
  const [tare, setTare] = useState('')
  const [kind, setKind] = useState<LoadKind>('sorted')
  const [lines, setLines] = useState<LineDraft[]>([blankLine()])
  const [mixedRate, setMixedRate] = useState('')
  const [extra, setExtra] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Fill the form once when editing.
  useEffect(() => {
    if (!editing || ready || !existing || b.loading) return
    setDate(existing.date)
    setPartyId(existing.party_id)
    setVehicle(existing.vehicle_no ?? '')
    setGross(String(existing.gross_kg))
    setTare(existing.tare_kg ? String(existing.tare_kg) : '')
    setKind(existing.kind)
    setNotes(existing.notes ?? '')
    const ls = live(b.data.load_lines).filter((l) => l.load_id === existing.id)
    if (ls.length)
      setLines(
        ls.map((l) => ({
          id: l.id,
          materialId: l.material_id,
          kg: String(l.weight_kg),
          rate: String(live(b.data.load_line_prices).find((p) => p.load_line_id === l.id)?.rate_per_kg ?? ''),
        })),
      )
    const price = live(b.data.load_prices).find((p) => p.load_id === existing.id)
    setMixedRate(price?.mixed_rate != null ? String(price.mixed_rate) : '')
    setExtra(price?.extra_cost ? String(price.extra_cost) : '')
    setReady(true)
  }, [editing, ready, existing, b.loading, b.data])

  const g = f.parseNum(gross) ?? 0
  const tr = f.parseNum(tare) ?? 0
  const net = Math.max(0, g - tr)
  const linesKg = lines.reduce((a, l) => a + (f.parseNum(l.kg) ?? 0), 0)
  const singleBlank = kind === 'sorted' && lines.length === 1 && !lines[0]!.kg.trim()
  const diff = kind === 'sorted' && !singleBlank && net > 0 ? linesKg - net : 0

  async function submit() {
    setError(null)
    if (!partyId) return setError(`${t('vendor')}: ${t('required')}`)
    if (!(g > 0)) return setError(`${t('gross')}: ${t('required')}`)
    if (tr > g) return setError(`${t('tare')} > ${t('gross')}`)
    const filled = lines.filter((l) => l.materialId)
    if (kind === 'sorted' && !filled.length) return setError(`${t('material')}: ${t('required')}`)

    setBusy(true)
    const base =
      existing ?? newRow<Load>({ date, party_id: partyId, vehicle_no: null, gross_kg: 0, tare_kg: 0, kind, sorted_at: null, loss_kg: 0, notes: null })
    const load: Load = {
      ...base,
      date,
      party_id: partyId,
      vehicle_no: vehicle.trim().toUpperCase() || null,
      gross_kg: g,
      tare_kg: tr,
      kind,
      notes: notes.trim() || null,
    }

    const batch: Parameters<typeof saveMany>[0] = { loads: [load] }
    if (kind === 'sorted') {
      const keep = filled.map((l) => {
        const kgv = singleBlank ? net : (f.parseNum(l.kg) ?? 0)
        const prev = b.data.load_lines.find((x) => x.id === l.id)
        return {
          draft: l,
          row: {
            ...(prev ?? newRow<LoadLine>({ id: l.id, load_id: load.id, material_id: '', weight_kg: 0 })),
            load_id: load.id,
            material_id: l.materialId,
            weight_kg: kgv,
          },
        }
      })
      if (keep.some((k) => !(k.row.weight_kg > 0))) {
        setBusy(false)
        return setError(`${t('weightKg')}: ${t('required')}`)
      }
      batch.load_lines = keep.map((k) => k.row)
      if (canSeeMoney) {
        batch.load_line_prices = keep
          .filter((k) => f.parseNum(k.draft.rate) != null)
          .map((k) => {
            const prev = b.data.load_line_prices.find((p) => p.load_line_id === k.row.id)
            return {
              ...(prev ?? newRow<LoadLinePrice>({ id: k.row.id, load_line_id: k.row.id, rate_per_kg: 0 })),
              rate_per_kg: f.parseNum(k.draft.rate)!,
              deleted_at: null,
            }
          })
      }
      // Lines removed while editing.
      const keepIds = new Set(keep.map((k) => k.row.id))
      const gone = live(b.data.load_lines)
        .filter((l) => l.load_id === load.id && !keepIds.has(l.id))
        .map((l) => l.id)
      if (gone.length) await remove('load_lines', gone)
    }
    if (canSeeMoney && (mixedRate.trim() || extra.trim() || live(b.data.load_prices).some((p) => p.load_id === load.id))) {
      const prev = b.data.load_prices.find((p) => p.load_id === load.id)
      batch.load_prices = [
        {
          ...(prev ?? newRow<LoadPrice>({ id: load.id, load_id: load.id, mixed_rate: null, extra_cost: 0 })),
          mixed_rate: kind === 'mixed' ? f.parseNum(mixedRate) : null,
          extra_cost: f.parseNum(extra) ?? 0,
          deleted_at: null,
        },
      ]
    }
    await saveMany(batch)
    nav(`/inward/${load.id}`, { replace: true })
  }

  if (editing && !existing && !b.loading)
    return (
      <Page title={t('inward')} back="/inward">
        <Empty title={t('noLoads')} />
      </Page>
    )

  return (
    <Page title={editing ? t('edit') : t('newInward')} back>
      <div className="space-y-5 pt-2">
        <div className="grid grid-cols-[1fr_1.4fr] gap-3">
          <Field label={t('date')}>{(fid) => <Input id={fid} type="date" value={date} max={f.today()} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label={t('vehicleNo')}>
            {(fid) => <Input id={fid} placeholder="MH 12 AB 1234" autoCapitalize="characters" value={vehicle} onChange={(e) => setVehicle(e.target.value)} />}
          </Field>
        </div>

        <Field label={t('vendor')}>{(fid) => <PartyPicker id={fid} books={b} kind="vendor" value={partyId} onChange={setPartyId} />}</Field>

        <div>
          <p className="mb-1.5 flex items-center gap-2 text-sm font-medium">
            <Scale className="size-4 text-steel" /> {t('kanta')}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label={<span className="text-steel">{t('gross')}</span>}>
              {(fid) => <NumInput id={fid} unit={t('kgUnit')} placeholder="0" value={gross} onChange={(e) => setGross(e.target.value)} />}
            </Field>
            <Field label={<span className="text-steel">{t('tare')}</span>}>
              {(fid) => <NumInput id={fid} unit={t('kgUnit')} placeholder="0" value={tare} onChange={(e) => setTare(e.target.value)} />}
            </Field>
          </div>
          <div className="mt-3 flex items-baseline justify-between rounded-xl bg-well px-4 py-3">
            <span className="text-sm text-steel">{t('net')}</span>
            <span className="font-display text-2xl font-bold num">{f.kg(net, lang)}</span>
          </div>
        </div>

        <Field label={t('loadType')}>
          {() => (
            <Segmented<LoadKind>
              value={kind}
              onChange={(k) => !editing && setKind(k)}
              options={[
                { value: 'sorted', label: t('sortedLoad'), hint: t('sortedLoadHint') },
                { value: 'mixed', label: t('mixedLoad'), hint: t('mixedLoadHint') },
              ]}
            />
          )}
        </Field>

        {kind === 'sorted' ? (
          <div>
            <LinesEditor books={b} lines={lines} onChange={setLines} showRate={canSeeMoney} kgPlaceholder={lines.length === 1 && net ? String(net) : '0'} />
            {diff !== 0 && Math.abs(diff) >= 0.5 && (
              <p className="mt-2 text-sm text-brand-deep num">
                {t('linesTotal')} {f.kg(linesKg, lang)} {t('differs')} {f.kg(Math.abs(diff), lang)}
              </p>
            )}
          </div>
        ) : (
          canSeeMoney && (
            <Field
              label={t('mixedRate')}
              hint={net && f.parseNum(mixedRate) != null ? `${t('loadValue')}: ${f.inr(net * f.parseNum(mixedRate)!, lang)}` : undefined}
            >
              {(fid) => <NumInput id={fid} unit={t('perKg')} placeholder="0" value={mixedRate} onChange={(e) => setMixedRate(e.target.value)} />}
            </Field>
          )
        )}

        {canSeeMoney && (
          <Field label={`${t('extraCost')} (${t('optional')})`} hint={t('extraCostHint')}>
            {(fid) => <NumInput id={fid} unit="₹" placeholder="0" value={extra} onChange={(e) => setExtra(e.target.value)} />}
          </Field>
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

/* ── Detail ─────────────────────────────────────────────────────────────── */
export function InwardDetail() {
  const { id } = useParams()
  const { t, lang } = useT()
  const { canSeeMoney, isManager } = useSession()
  const b = useBooks()
  const nav = useNavigate()
  const load = b.data.loads.find((l) => l.id === id && !l.deleted_at)
  const costs = useMemo(() => lineCosts(b.data), [b.data])

  if (!load)
    return (
      <Page title={t('inward')} back="/inward">
        {!b.loading && <Empty title={t('noLoads')} />}
      </Page>
    )

  const lines = live(b.data.load_lines).filter((l) => l.load_id === load.id)
  const net = netKg(load)
  const waiting = load.kind === 'mixed' && !load.sorted_at
  const vendorValue = canSeeMoney ? loadVendorValue(load, b.data) : null
  const price = live(b.data.load_prices).find((p) => p.load_id === load.id)
  const party = b.partyById.get(load.party_id)

  async function del() {
    if (!confirm(t('deleteConfirm'))) return
    const lineIds = lines.map((l) => l.id)
    await remove('load_lines', lineIds)
    await remove(
      'load_line_prices',
      live(b.data.load_line_prices)
        .filter((p) => lineIds.includes(p.load_line_id))
        .map((p) => p.id),
    )
    if (price) await remove('load_prices', [price.id])
    await remove('loads', [load!.id])
    nav('/inward', { replace: true })
  }

  return (
    <Page
      title={party?.name ?? t('inward')}
      back="/inward"
      action={
        <ButtonLink to={`/inward/${load.id}/edit`} variant="ghost">
          <Pencil className="size-4" /> {t('edit')}
        </ButtonLink>
      }
    >
      <p className="px-1 text-steel">
        {f.dateLong(load.date, lang)}
        {load.vehicle_no ? ` · ${load.vehicle_no}` : ''}
      </p>

      <Card className="mt-4 p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Kv label={t('gross')} value={f.kg(Number(load.gross_kg), lang)} />
          <Kv label={t('tare')} value={f.kg(Number(load.tare_kg), lang)} />
          <Kv label={t('net')} value={f.kg(net, lang)} strong />
        </div>
      </Card>

      <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
        <Chip tone={waiting ? 'brand' : 'in'}>
          {load.kind === 'mixed' ? (waiting ? t('waitingSort') : `${t('mixedLoad')} · ${t('sorted')}`) : t('sortedLoad')}
        </Chip>
        {canSeeMoney && vendorValue == null && <Chip tone="loss">{t('noRate')}</Chip>}
      </div>

      {waiting && (
        <div className="mt-4">
          <ButtonLink to={`/inward/${load.id}/sort`} block>
            {t('sortNow')}
          </ButtonLink>
          {lines.length > 0 && (
            <p className="mt-2 text-center text-sm text-steel num">
              {f.kg(
                lines.reduce((a, l) => a + Number(l.weight_kg), 0),
                lang,
              )}{' '}
              {t('sortedOutOf')} {f.kg(net, lang)}
            </p>
          )}
        </div>
      )}

      {(!waiting || lines.length > 0) && (
        <Section title={t('materials')}>
          <List>
            {lines.map((l) => {
              const c = costs.find((x) => x.lineId === l.id)
              const r = live(b.data.load_line_prices).find((p) => p.load_line_id === l.id)
              return (
                <Row
                  key={l.id}
                  title={materialName(b.materialById.get(l.material_id), lang)}
                  sub={
                    canSeeMoney
                      ? load.kind === 'sorted'
                        ? r
                          ? f.rate(Number(r.rate_per_kg), lang)
                          : t('noRate')
                        : c?.cost != null
                          ? `${t('costShare')}: ${f.rate(c.cost / c.kg, lang)}`
                          : t('noRate')
                      : undefined
                  }
                  right={f.kg(Number(l.weight_kg), lang)}
                  rightSub={canSeeMoney && c?.cost != null ? f.inr(c.cost, lang) : undefined}
                />
              )
            })}
            {load.kind === 'mixed' && load.sorted_at && Number(load.loss_kg) > 0 && (
              <Row title={<span className="text-steel">{t('dust')}</span>} right={<span className="text-steel">{f.kg(Number(load.loss_kg), lang)}</span>} />
            )}
          </List>
          {canSeeMoney && load.kind === 'mixed' && load.sorted_at && (
            <p className="mt-2 px-1 text-sm text-steel">
              {lines.every((l) => (rateOn(b.data.rates, l.material_id, load.date, 'sell_rate') ?? 0) > 0) ? t('costShareHint') : t('costShareEqualHint')}
            </p>
          )}
        </Section>
      )}

      {canSeeMoney && (
        <Section title={t('loadValue')}>
          <Card className="divide-y divide-line">
            {load.kind === 'mixed' && <Line label={t('mixedRate')} value={price?.mixed_rate != null ? f.rate(Number(price.mixed_rate), lang) : t('noRate')} />}
            <Line label={t('vendorAmount')} value={f.inr(vendorValue, lang)} strong />
            {Number(price?.extra_cost ?? 0) > 0 && <Line label={t('extraCost')} value={f.inr(Number(price!.extra_cost), lang)} />}
          </Card>
        </Section>
      )}

      {load.notes && (
        <Section title={t('notes')}>
          <Card className="p-4 text-sm">{load.notes}</Card>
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

/* ── Sorting a mixed load ───────────────────────────────────────────────── */
export function SortLoad() {
  const { id } = useParams()
  const { t, lang } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const load = b.data.loads.find((l) => l.id === id && !l.deleted_at)
  const [lines, setLines] = useState<LineDraft[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (lines || !load) return
    const existing = live(b.data.load_lines).filter((l) => l.load_id === load.id)
    setLines(existing.length ? existing.map((l) => ({ id: l.id, materialId: l.material_id, kg: String(l.weight_kg), rate: '' })) : [blankLine()])
  }, [lines, load, b.data])

  if (!load || !lines)
    return (
      <Page title={t('sorting')} back>
        {null}
      </Page>
    )

  const net = netKg(load)
  const sortedKg = lines.reduce((a, l) => a + (f.parseNum(l.kg) ?? 0), 0)
  const dust = net - sortedKg
  const over = dust < -0.5

  async function store(finish: boolean) {
    const filled = lines!.filter((l) => l.materialId && (f.parseNum(l.kg) ?? 0) > 0)
    setBusy(true)
    const rows = filled.map((l) => {
      const prev = b.data.load_lines.find((x) => x.id === l.id)
      return {
        ...(prev ?? newRow<LoadLine>({ id: l.id, load_id: load!.id, material_id: '', weight_kg: 0 })),
        material_id: l.materialId,
        weight_kg: f.parseNum(l.kg)!,
      }
    })
    const keep = new Set(rows.map((r) => r.id))
    const gone = live(b.data.load_lines)
      .filter((l) => l.load_id === load!.id && !keep.has(l.id))
      .map((l) => l.id)
    if (gone.length) await remove('load_lines', gone)
    await saveMany({
      load_lines: rows,
      loads: [{ ...load!, sorted_at: finish ? nowIso() : null, loss_kg: finish ? Math.max(0, Math.round(dust * 1000) / 1000) : 0 }],
    })
    nav(`/inward/${load!.id}`, { replace: true })
  }

  return (
    <Page title={t('sorting')} back>
      <p className="px-1 text-steel">
        {b.partyById.get(load.party_id)?.name} · {f.date(load.date, lang)}
      </p>
      <p className="mt-2 px-1 text-sm text-steel">{t('sortingHint')}</p>

      <div className="mt-4">
        <LinesEditor books={b} lines={lines} onChange={setLines} showRate={false} />
      </div>

      <Card className="mt-4 divide-y divide-line">
        <Line label={t('net')} value={f.kg(net, lang)} />
        <Line label={t('sorted')} value={f.kg(sortedKg, lang)} />
        <Line
          label={t('dust')}
          value={over ? '—' : `${f.kg(Math.max(0, dust), lang)}${net ? ` (${Math.round((Math.max(0, dust) / net) * 1000) / 10}%)` : ''}`}
          strong
        />
      </Card>
      {over && <p className="mt-2 px-1 text-sm text-loss">{t('overNet')}</p>}

      <StickyActions>
        <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => store(false)}>
          {t('saveProgress')}
        </Button>
        <Button className="flex-1" disabled={busy || over || sortedKg <= 0} onClick={() => store(true)}>
          {t('finishSorting')}
        </Button>
      </StickyActions>
    </Page>
  )
}

function Kv({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs text-steel">{label}</p>
      <p className={`mt-1 num ${strong ? 'font-display text-xl font-bold' : 'font-medium'}`}>{value}</p>
    </div>
  )
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <span className="text-sm text-steel">{label}</span>
      <span className={`num ${strong ? 'font-semibold' : ''}`}>{value}</span>
    </div>
  )
}
