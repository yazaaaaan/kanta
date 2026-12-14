// All derived numbers: stock, cost of each kg, profit and party balances.
// Pure functions over plain rows, so they run the same online or offline and
// are easy to test. Money inputs are simply empty for staff (the server never
// sends them), which makes every money figure come out as "unknown".

import type {
  Load,
  LoadLine,
  LoadLinePrice,
  LoadPrice,
  Material,
  Party,
  PartyOpening,
  Payment,
  Rate,
  Sale,
  SaleLine,
  SaleLinePrice,
  StockAdjustment,
} from './model'

export interface Data {
  materials: Material[]
  parties: Party[]
  loads: Load[]
  load_lines: LoadLine[]
  sales: Sale[]
  sale_lines: SaleLine[]
  load_prices: LoadPrice[]
  load_line_prices: LoadLinePrice[]
  sale_line_prices: SaleLinePrice[]
  payments: Payment[]
  party_openings: PartyOpening[]
  rates: Rate[]
  stock_adjustments: StockAdjustment[]
}

const live = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at)
const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export const netKg = (l: Pick<Load, 'gross_kg' | 'tare_kg'>) => round(Number(l.gross_kg) - Number(l.tare_kg))

/** A load adds to stock once it is graded: sorted on arrival, or mixed and sorting finished. */
export const loadIsInStock = (l: Load) => l.kind === 'sorted' || !!l.sorted_at

/** Latest rate on or before `date`; if none, the earliest rate after it. */
export function rateOn(rates: Rate[], materialId: string, date: string, field: 'buy_rate' | 'sell_rate'): number | null {
  const mine = rates.filter((r) => r.material_id === materialId && r[field] != null && !r.deleted_at).sort((a, b) => a.date.localeCompare(b.date))
  if (!mine.length) return null
  const before = mine.filter((r) => r.date <= date)
  const pick = before.length ? before[before.length - 1]! : mine[0]!
  return Number(pick[field])
}

// ── Cost of every inward line ─────────────────────────────────────────────
export interface LineCost {
  lineId: string
  materialId: string
  date: string
  kg: number
  /** What we owe the vendor for this line (excludes our own extra costs). */
  vendorValue: number | null
  /** Full cost of this line including its share of extra costs. */
  cost: number | null
}

/**
 * Cost of each graded line of each load.
 * - Sorted load: line kg × its rate; extra costs shared by weight.
 * - Mixed load: (net kg × mixed rate + extra) shared across what sorting
 *   produced, in proportion to each material's selling value (so a kg of
 *   copper carries more of the cost than a kg of iron). If any material has
 *   no selling rate yet, the cost is shared equally per kg instead.
 * Dust/loss carries no cost of its own: its cost is absorbed by the good material.
 */
export function lineCosts(d: Pick<Data, 'loads' | 'load_lines' | 'load_prices' | 'load_line_prices' | 'rates'>): LineCost[] {
  const out: LineCost[] = []
  const prices = new Map(live(d.load_prices).map((p) => [p.load_id, p]))
  const linePrices = new Map(live(d.load_line_prices).map((p) => [p.load_line_id, p]))
  const linesByLoad = groupBy(live(d.load_lines), (l) => l.load_id)

  for (const load of live(d.loads)) {
    if (!loadIsInStock(load)) continue
    const lines = linesByLoad.get(load.id) ?? []
    if (!lines.length) continue
    const price = prices.get(load.id)
    const extra = Number(price?.extra_cost ?? 0)
    const totalKg = sum(lines.map((l) => Number(l.weight_kg)))

    if (load.kind === 'sorted') {
      for (const l of lines) {
        const kg = Number(l.weight_kg)
        const rate = linePrices.get(l.id)?.rate_per_kg
        const vendorValue = rate == null ? null : round(kg * Number(rate), 2)
        const cost = vendorValue == null ? null : round(vendorValue + (totalKg ? (extra * kg) / totalKg : 0), 2)
        out.push({ lineId: l.id, materialId: l.material_id, date: load.date, kg, vendorValue, cost })
      }
      continue
    }

    // Mixed
    const mixedRate = price?.mixed_rate
    const vendorTotal = mixedRate == null ? null : netKg(load) * Number(mixedRate)
    const total = vendorTotal == null ? null : vendorTotal + extra
    const sellRates = lines.map((l) => rateOn(d.rates, l.material_id, load.date, 'sell_rate'))
    const useValue = sellRates.every((r) => r != null && r > 0)
    const weights = lines.map((l, i) => (useValue ? Number(l.weight_kg) * sellRates[i]! : Number(l.weight_kg)))
    const weightSum = sum(weights)
    lines.forEach((l, i) => {
      const share = weightSum ? weights[i]! / weightSum : 0
      out.push({
        lineId: l.id,
        materialId: l.material_id,
        date: load.date,
        kg: Number(l.weight_kg),
        vendorValue: vendorTotal == null ? null : round(vendorTotal * share, 2),
        cost: total == null ? null : round(total * share, 2),
      })
    })
  }
  return out
}

/** What the vendor is owed for a load (null until it has a rate). */
export function loadVendorValue(load: Load, d: Pick<Data, 'load_lines' | 'load_prices' | 'load_line_prices'>): number | null {
  if (load.kind === 'mixed') {
    const p = live(d.load_prices).find((x) => x.load_id === load.id)
    return p?.mixed_rate == null ? null : round(netKg(load) * Number(p.mixed_rate), 2)
  }
  const lines = live(d.load_lines).filter((l) => l.load_id === load.id)
  if (!lines.length) return null
  const rates = new Map(live(d.load_line_prices).map((p) => [p.load_line_id, Number(p.rate_per_kg)]))
  let total = 0
  for (const l of lines) {
    const r = rates.get(l.id)
    if (r == null) return null
    total += Number(l.weight_kg) * r
  }
  return round(total, 2)
}

// ── Stock, average cost and profit (moving average) ───────────────────────
export interface MaterialStock {
  materialId: string
  inKg: number
  outKg: number
  adjustKg: number
  stockKg: number
  /** Average cost of the kg currently in stock (₹/kg), null when unknown. */
  avgCost: number | null
  value: number | null
  low: boolean
}

export interface SaleLineResult {
  lineId: string
  saleId: string
  materialId: string
  date: string
  kg: number
  rate: number | null
  value: number | null
  costAtSale: number | null
  profit: number | null
}

export interface Ledger {
  stock: Map<string, MaterialStock>
  saleLines: Map<string, SaleLineResult>
  /** Mixed loads waiting to be sorted, and their total net weight. */
  toSort: { loads: Load[]; kg: number }
  /** Graded inward lines that still have no rate (managers should fill them). */
  unpricedInwardLines: number
  unpricedSaleLines: number
}

export function ledger(d: Data): Ledger {
  const costs = lineCosts(d)
  const salesById = new Map(live(d.sales).map((s) => [s.id, s]))
  const salePrices = new Map(live(d.sale_line_prices).map((p) => [p.sale_line_id, p]))

  type Ev =
    | { kind: 'in'; date: string; order: number; materialId: string; kg: number; cost: number | null }
    | { kind: 'out'; date: string; order: number; materialId: string; kg: number; line: SaleLine; saleId: string }
    | { kind: 'adj'; date: string; order: number; materialId: string; kg: number; rate: number | null }

  const events: Ev[] = []
  for (const c of costs) events.push({ kind: 'in', date: c.date, order: 0, materialId: c.materialId, kg: c.kg, cost: c.cost })
  for (const a of live(d.stock_adjustments))
    events.push({
      kind: 'adj',
      date: a.date,
      order: 1,
      materialId: a.material_id,
      kg: Number(a.delta_kg),
      rate: a.rate_per_kg == null ? null : Number(a.rate_per_kg),
    })
  for (const l of live(d.sale_lines)) {
    const s = salesById.get(l.sale_id)
    if (!s) continue
    events.push({ kind: 'out', date: s.date, order: 2, materialId: l.material_id, kg: Number(l.weight_kg), line: l, saleId: s.id })
  }
  // Within a day: arrivals first, then corrections, then sales.
  events.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)

  type Acc = { inKg: number; outKg: number; adjustKg: number; qty: number; costedQty: number; costedValue: number }
  const acc = new Map<string, Acc>()
  const get = (id: string) => {
    let a = acc.get(id)
    if (!a) acc.set(id, (a = { inKg: 0, outKg: 0, adjustKg: 0, qty: 0, costedQty: 0, costedValue: 0 }))
    return a
  }
  const saleLines = new Map<string, SaleLineResult>()

  for (const e of events) {
    const a = get(e.materialId)
    const avg = a.costedQty > 0 ? a.costedValue / a.costedQty : null
    if (e.kind === 'in') {
      a.inKg += e.kg
      a.qty += e.kg
      if (e.cost != null) {
        a.costedQty += e.kg
        a.costedValue += e.cost
      }
    } else if (e.kind === 'adj') {
      a.adjustKg += e.kg
      a.qty += e.kg
      if (e.kg > 0 && e.rate != null) {
        // Stock added with the price it was bought at: costed like an arrival.
        a.costedQty += e.kg
        a.costedValue += e.kg * e.rate
      } else if (avg != null) {
        // Corrections move quantity at the current average cost.
        a.costedQty = Math.max(0, a.costedQty + e.kg)
        a.costedValue = avg * a.costedQty
      }
    } else {
      a.outKg += e.kg
      a.qty -= e.kg
      if (avg != null) {
        const take = Math.min(e.kg, a.costedQty)
        a.costedQty -= take
        a.costedValue = avg * a.costedQty
      }
      const rateRow = salePrices.get(e.line.id)
      const rate = rateRow ? Number(rateRow.rate_per_kg) : null
      const value = rate == null ? null : round(rate * e.kg, 2)
      const costAtSale = avg == null ? null : round(avg * e.kg, 2)
      saleLines.set(e.line.id, {
        lineId: e.line.id,
        saleId: e.saleId,
        materialId: e.materialId,
        date: e.date,
        kg: e.kg,
        rate,
        value,
        costAtSale,
        profit: value == null || costAtSale == null ? null : round(value - costAtSale, 2),
      })
    }
  }

  const stock = new Map<string, MaterialStock>()
  for (const m of live(d.materials)) {
    const a = acc.get(m.id) ?? { inKg: 0, outKg: 0, adjustKg: 0, qty: 0, costedQty: 0, costedValue: 0 }
    const exactAvg = a.costedQty > 0 ? a.costedValue / a.costedQty : null
    const avgCost = exactAvg == null ? null : round(exactAvg, 2)
    const stockKg = round(a.qty)
    stock.set(m.id, {
      materialId: m.id,
      inKg: round(a.inKg),
      outKg: round(a.outKg),
      adjustKg: round(a.adjustKg),
      stockKg,
      avgCost,
      value: exactAvg == null ? null : round(Math.max(0, stockKg) * exactAvg, 2),
      low: Number(m.low_stock_kg) > 0 && stockKg <= Number(m.low_stock_kg),
    })
  }

  const waiting = live(d.loads).filter((l) => l.kind === 'mixed' && !l.sorted_at)
  return {
    stock,
    saleLines,
    toSort: { loads: waiting, kg: round(sum(waiting.map(netKg))) },
    unpricedInwardLines: costs.filter((c) => c.cost == null).length,
    unpricedSaleLines: [...saleLines.values()].filter((s) => s.rate == null).length,
  }
}

// ── Party balances ────────────────────────────────────────────────────────
export interface PartyBalance {
  partyId: string
  purchases: number // what we owe them for loads
  sales: number // what they owe us for goods
  paid: number
  received: number
  opening: number
  /** Positive: they owe us. Negative: we owe them. */
  balance: number
  unpriced: number // entries without a rate, not counted yet
}

export function partyBalances(d: Data, l: Ledger = ledger(d)): Map<string, PartyBalance> {
  const res = new Map<string, PartyBalance>()
  const get = (id: string) => {
    let b = res.get(id)
    if (!b) res.set(id, (b = { partyId: id, purchases: 0, sales: 0, paid: 0, received: 0, opening: 0, balance: 0, unpriced: 0 }))
    return b
  }
  for (const p of live(d.parties)) get(p.id)

  for (const load of live(d.loads)) {
    const b = get(load.party_id)
    const v = loadVendorValue(load, d)
    if (v == null) b.unpriced += 1
    else b.purchases += v
  }
  const saleTotals = new Map<string, { value: number; missing: boolean }>()
  for (const r of l.saleLines.values()) {
    const t = saleTotals.get(r.saleId) ?? { value: 0, missing: false }
    if (r.value == null) t.missing = true
    else t.value += r.value
    saleTotals.set(r.saleId, t)
  }
  for (const s of live(d.sales)) {
    const b = get(s.party_id)
    const t = saleTotals.get(s.id)
    if (!t || t.missing) b.unpriced += 1
    if (t) b.sales += t.value
  }
  for (const p of live(d.payments)) {
    const b = get(p.party_id)
    if (p.direction === 'paid') b.paid += Number(p.amount)
    else b.received += Number(p.amount)
  }
  for (const o of live(d.party_openings)) get(o.party_id).opening += Number(o.amount)

  for (const b of res.values()) {
    b.purchases = round(b.purchases, 2)
    b.sales = round(b.sales, 2)
    b.balance = round(b.opening + b.sales - b.received - b.purchases + b.paid, 2)
  }
  return res
}

function groupBy<T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>()
  for (const x of xs) {
    const k = key(x)
    const arr = m.get(k)
    if (arr) arr.push(x)
    else m.set(k, [x])
  }
  return m
}

// ── Growth, month by month ───────────────────────────────────────────────
export interface MonthGrowth {
  /** YYYY-MM */
  month: string
  /** What the inward loads of the month cost (priced loads only). */
  purchases: number
  /** What the sales of the month were billed for (priced lines only). */
  sales: number
  /** Profit on the sales of the month (lines with both a rate and a cost). */
  profit: number
  /** Tonnes in the godown at the end of the month (sorted stock only). */
  stockKg: number
  inKg: number
  outKg: number
}

/** The last `count` months, oldest first, ending with the month of `today`. */
export function growth(d: Data, today: string, count = 6, l: Ledger = ledger(d)): MonthGrowth[] {
  const end = today.slice(0, 7)
  const months: string[] = []
  const [y, m] = end.split('-').map(Number) as [number, number]
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1))
    months.push(dt.toISOString().slice(0, 7))
  }
  const rows = new Map(months.map((k) => [k, { month: k, purchases: 0, sales: 0, profit: 0, stockKg: 0, inKg: 0, outKg: 0 }]))
  const first = months[0]!

  for (const load of live(d.loads)) {
    const r = rows.get(load.date.slice(0, 7))
    if (r) r.purchases += loadVendorValue(load, d) ?? 0
  }
  for (const s of l.saleLines.values()) {
    const r = rows.get(s.date.slice(0, 7))
    if (!r) continue
    r.sales += s.value ?? 0
    r.profit += s.profit ?? 0
  }

  // Stock: everything before the first month is the opening figure; then add each month's movement.
  const salesById = new Map(live(d.sales).map((s) => [s.id, s]))
  const moves: { month: string; kg: number; dir: 'in' | 'out' | 'adj' }[] = []
  for (const c of lineCosts(d)) moves.push({ month: c.date.slice(0, 7), kg: c.kg, dir: 'in' })
  for (const a of live(d.stock_adjustments)) moves.push({ month: a.date.slice(0, 7), kg: Number(a.delta_kg), dir: 'adj' })
  for (const sl of live(d.sale_lines)) {
    const s = salesById.get(sl.sale_id)
    if (s) moves.push({ month: s.date.slice(0, 7), kg: Number(sl.weight_kg), dir: 'out' })
  }
  let running = 0
  for (const mv of moves) if (mv.month < first) running += mv.dir === 'out' ? -mv.kg : mv.kg
  for (const k of months) {
    const r = rows.get(k)!
    for (const mv of moves) {
      if (mv.month !== k) continue
      if (mv.dir === 'in') r.inKg += mv.kg
      if (mv.dir === 'out') r.outKg += mv.kg
      running += mv.dir === 'out' ? -mv.kg : mv.kg
    }
    r.stockKg = round(Math.max(0, running))
  }
  return months.map((k) => {
    const r = rows.get(k)!
    return { ...r, purchases: round(r.purchases, 2), sales: round(r.sales, 2), profit: round(r.profit, 2), inKg: round(r.inKg), outKg: round(r.outKg) }
  })
}

// ── Where a material came from ────────────────────────────────────────────
export interface VendorSource {
  partyId: string
  kg: number
  loads: number
  /** Share of everything collected of this material, 0–1. */
  share: number
  /** Average price paid to this vendor (₹/kg) over the priced kg, null if none priced. */
  avgRate: number | null
}

/** Everything collected of one material, vendor by vendor (biggest first). Sorted stock only. */
export function sourcesFor(d: Pick<Data, 'loads' | 'load_lines' | 'load_prices' | 'load_line_prices' | 'rates'>, materialId: string): VendorSource[] {
  const lineToLoad = new Map(live(d.load_lines).map((l) => [l.id, l.load_id]))
  const loadById = new Map(live(d.loads).map((l) => [l.id, l]))
  const acc = new Map<string, { kg: number; loads: Set<string>; pricedKg: number; paid: number }>()
  for (const c of lineCosts(d)) {
    if (c.materialId !== materialId) continue
    const load = loadById.get(lineToLoad.get(c.lineId) ?? '')
    if (!load) continue
    let a = acc.get(load.party_id)
    if (!a) acc.set(load.party_id, (a = { kg: 0, loads: new Set(), pricedKg: 0, paid: 0 }))
    a.kg += c.kg
    a.loads.add(load.id)
    if (c.vendorValue != null) {
      a.pricedKg += c.kg
      a.paid += c.vendorValue
    }
  }
  const total = sum([...acc.values()].map((a) => a.kg))
  return [...acc.entries()]
    .map(([partyId, a]) => ({
      partyId,
      kg: round(a.kg),
      loads: a.loads.size,
      share: total ? a.kg / total : 0,
      avgRate: a.pricedKg ? round(a.paid / a.pricedKg, 2) : null,
    }))
    .sort((x, y) => y.kg - x.kg)
}
