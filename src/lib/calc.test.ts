import { describe, expect, it } from 'vitest'
import { growth, ledger, sourcesFor, lineCosts, netKg, partyBalances, rateOn, type Data } from './calc'

const base = { created_at: '', updated_at: '', deleted_at: null }
const mat = (id: string, low = 0) => ({ ...base, id, name: id, name_hi: null, low_stock_kg: low, sort_order: 0, active: true })
const empty = (): Data => ({
  materials: [mat('iron', 1000), mat('copper'), mat('plastic')],
  parties: [
    { ...base, id: 'v1', kind: 'vendor', name: 'Ramesh', phone: null, place: null, notes: null },
    { ...base, id: 'b1', kind: 'buyer', name: 'Steel Co', phone: null, place: null, notes: null },
  ],
  loads: [],
  load_lines: [],
  sales: [],
  sale_lines: [],
  load_prices: [],
  load_line_prices: [],
  sale_line_prices: [],
  payments: [],
  party_openings: [],
  rates: [],
  stock_adjustments: [],
})
const load = (id: string, kind: 'sorted' | 'mixed', gross: number, tare: number, date = '2026-12-01', sorted_at: string | null = null) => ({
  ...base,
  id,
  date,
  party_id: 'v1',
  vehicle_no: null,
  gross_kg: gross,
  tare_kg: tare,
  kind,
  sorted_at,
  loss_kg: 0,
  notes: null,
})
const line = (id: string, load_id: string, material_id: string, weight_kg: number) => ({ ...base, id, load_id, material_id, weight_kg })
const sale = (id: string, date: string) => ({ ...base, id, date, party_id: 'b1', vehicle_no: null, notes: null })
const sline = (id: string, sale_id: string, material_id: string, weight_kg: number) => ({ ...base, id, sale_id, material_id, weight_kg })

describe('net weight', () => {
  it('is gross minus tare from the kanta slip', () => {
    expect(netKg({ gross_kg: 12450, tare_kg: 4200 })).toBe(8250)
  })
})

describe('stock', () => {
  it('adds sorted loads, subtracts sales and applies corrections', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 5000, 1000))
    d.load_lines.push(line('l1', 'L1', 'iron', 4000))
    d.sales.push(sale('S1', '2026-12-02'))
    d.sale_lines.push(sline('s1', 'S1', 'iron', 2500))
    d.stock_adjustments.push({ ...base, id: 'a1', material_id: 'iron', date: '2026-12-03', delta_kg: -50, reason: 'count' })
    const iron = ledger(d).stock.get('iron')!
    expect(iron).toMatchObject({ inKg: 4000, outKg: 2500, adjustKg: -50, stockKg: 1450 })
  })

  it('keeps mixed loads out of stock until sorting is finished', () => {
    const d = empty()
    d.loads.push(load('M1', 'mixed', 3000, 1000))
    d.load_lines.push(line('m1', 'M1', 'iron', 1500)) // sorting in progress
    const l = ledger(d)
    expect(l.stock.get('iron')!.stockKg).toBe(0)
    expect(l.toSort.kg).toBe(2000)

    d.loads[0] = { ...d.loads[0]!, sorted_at: '2026-12-02T10:00:00Z' }
    const after = ledger(d)
    expect(after.stock.get('iron')!.stockKg).toBe(1500)
    expect(after.toSort.kg).toBe(0)
  })

  it('flags low stock against the material threshold', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 900, 0))
    d.load_lines.push(line('l1', 'L1', 'iron', 900))
    expect(ledger(d).stock.get('iron')!.low).toBe(true)
  })

  it('ignores deleted rows', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 900, 0))
    d.load_lines.push({ ...line('l1', 'L1', 'iron', 900), deleted_at: '2026-12-05' })
    expect(ledger(d).stock.get('iron')!.stockKg).toBe(0)
  })
})

describe('cost of mixed loads', () => {
  it('shares the cost by selling value, so copper carries more than iron', () => {
    const d = empty()
    // 1,000 kg net mixed at ₹40/kg = ₹40,000, plus ₹1,000 labour.
    d.loads.push(load('M1', 'mixed', 1000, 0, '2026-12-01', '2026-12-01T12:00:00Z'))
    d.load_lines.push(line('m1', 'M1', 'iron', 900), line('m2', 'M1', 'copper', 50)) // 50 kg dust
    d.load_prices.push({ ...base, id: 'M1', load_id: 'M1', mixed_rate: 40, extra_cost: 1000 })
    d.rates.push(
      { ...base, id: 'r1', material_id: 'iron', date: '2026-11-30', buy_rate: null, sell_rate: 30 },
      { ...base, id: 'r2', material_id: 'copper', date: '2026-11-30', buy_rate: null, sell_rate: 600 },
    )
    const costs = lineCosts(d)
    const iron = costs.find((c) => c.lineId === 'm1')!
    const copper = costs.find((c) => c.lineId === 'm2')!
    // Selling value: iron 27,000, copper 30,000 → shares 27/57 and 30/57 of ₹41,000.
    expect(iron.cost).toBeCloseTo((41000 * 27000) / 57000, 1)
    expect(copper.cost).toBeCloseTo((41000 * 30000) / 57000, 1)
    expect(iron.cost! + copper.cost!).toBeCloseTo(41000, 1)
  })

  it('falls back to an equal cost per kg when a selling rate is missing', () => {
    const d = empty()
    d.loads.push(load('M1', 'mixed', 1000, 0, '2026-12-01', '2026-12-01T12:00:00Z'))
    d.load_lines.push(line('m1', 'M1', 'iron', 600), line('m2', 'M1', 'plastic', 200))
    d.load_prices.push({ ...base, id: 'M1', load_id: 'M1', mixed_rate: 20, extra_cost: 0 })
    const costs = lineCosts(d)
    expect(costs.find((c) => c.lineId === 'm1')!.cost).toBe(15000)
    expect(costs.find((c) => c.lineId === 'm2')!.cost).toBe(5000)
  })
})

describe('profit', () => {
  it('uses the moving average cost at the time of each sale', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 1000, 0, '2026-12-01'), load('L2', 'sorted', 1000, 0, '2026-12-03'))
    d.load_lines.push(line('l1', 'L1', 'iron', 1000), line('l2', 'L2', 'iron', 1000))
    d.load_line_prices.push({ ...base, id: 'l1', load_line_id: 'l1', rate_per_kg: 30 }, { ...base, id: 'l2', load_line_id: 'l2', rate_per_kg: 36 })
    d.sales.push(sale('S1', '2026-12-02'), sale('S2', '2026-12-04'))
    d.sale_lines.push(sline('s1', 'S1', 'iron', 500), sline('s2', 'S2', 'iron', 500))
    d.sale_line_prices.push({ ...base, id: 's1', sale_line_id: 's1', rate_per_kg: 38 }, { ...base, id: 's2', sale_line_id: 's2', rate_per_kg: 40 })
    const l = ledger(d)
    expect(l.saleLines.get('s1')!.profit).toBe(4000) // (38−30)×500
    // After S1: 500 kg @30; L2 adds 1000 @36 → avg 34.
    expect(l.saleLines.get('s2')!.profit).toBe(3000) // (40−34)×500
    const iron = l.stock.get('iron')!
    expect(iron.stockKg).toBe(1000)
    expect(iron.avgCost).toBe(34)
    expect(iron.value).toBe(34000)
  })

  it('leaves profit unknown when the sale has no rate (staff entry)', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 100, 0))
    d.load_lines.push(line('l1', 'L1', 'iron', 100))
    d.sales.push(sale('S1', '2026-12-02'))
    d.sale_lines.push(sline('s1', 'S1', 'iron', 50))
    const l = ledger(d)
    expect(l.saleLines.get('s1')!.profit).toBeNull()
    expect(l.unpricedSaleLines).toBe(1)
    expect(l.unpricedInwardLines).toBe(1)
  })
})

describe('party balances', () => {
  it('nets purchases, sales, payments and opening balance', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 1000, 0))
    d.load_lines.push(line('l1', 'L1', 'iron', 1000))
    d.load_line_prices.push({ ...base, id: 'l1', load_line_id: 'l1', rate_per_kg: 30 })
    d.payments.push({ ...base, id: 'p1', party_id: 'v1', date: '2026-12-02', direction: 'paid', amount: 20000, mode: 'cash', note: null })
    d.party_openings.push({ ...base, id: 'v1', party_id: 'v1', amount: -5000 })
    const v = partyBalances(d).get('v1')!
    // We owe: 5,000 old + 30,000 load − 20,000 paid = 15,000 → balance −15,000.
    expect(v.balance).toBe(-15000)
  })

  it('counts buyer sales as money owed to us', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 1000, 0))
    d.load_lines.push(line('l1', 'L1', 'iron', 1000))
    d.sales.push(sale('S1', '2026-12-02'))
    d.sale_lines.push(sline('s1', 'S1', 'iron', 400))
    d.sale_line_prices.push({ ...base, id: 's1', sale_line_id: 's1', rate_per_kg: 40 })
    d.payments.push({ ...base, id: 'p1', party_id: 'b1', date: '2026-12-03', direction: 'received', amount: 10000, mode: 'upi', note: null })
    expect(partyBalances(d).get('b1')!.balance).toBe(6000)
  })
})

describe('rateOn', () => {
  it('picks the latest rate on or before the date', () => {
    const rates = [
      { ...base, id: 'a', material_id: 'iron', date: '2026-12-01', buy_rate: 30, sell_rate: 35 },
      { ...base, id: 'b', material_id: 'iron', date: '2026-12-05', buy_rate: 32, sell_rate: 37 },
    ]
    expect(rateOn(rates, 'iron', '2026-12-04', 'sell_rate')).toBe(35)
    expect(rateOn(rates, 'iron', '2026-12-09', 'sell_rate')).toBe(37)
    expect(rateOn(rates, 'iron', '2026-11-01', 'sell_rate')).toBe(35)
  })
})

describe('growth by month', () => {
  it('adds purchases, sales, profit and month-end stock', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 3000, 1000, '2026-10-05'), load('L2', 'sorted', 2000, 1000, '2026-12-02'))
    d.load_lines.push(line('a', 'L1', 'iron', 2000), line('b', 'L2', 'iron', 1000))
    d.load_line_prices.push({ ...base, id: 'a', load_line_id: 'a', rate_per_kg: 30 }, { ...base, id: 'b', load_line_id: 'b', rate_per_kg: 30 })
    d.sales.push(sale('S1', '2026-11-10'))
    d.sale_lines.push(sline('s', 'S1', 'iron', 500))
    d.sale_line_prices.push({ ...base, id: 's', sale_line_id: 's', rate_per_kg: 40 })
    const g = growth(d, '2026-12-14', 3)
    expect(g.map((r) => r.month)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(g.map((r) => r.purchases)).toEqual([60000, 0, 30000])
    expect(g[1]).toMatchObject({ sales: 20000, profit: 5000, outKg: 500 })
    expect(g.map((r) => r.stockKg)).toEqual([2000, 1500, 2500])
  })

  it('carries stock from before the window as the opening figure', () => {
    const d = empty()
    d.loads.push(load('L1', 'sorted', 1500, 500, '2025-01-01'))
    d.load_lines.push(line('a', 'L1', 'iron', 1000))
    expect(growth(d, '2026-12-14', 2).map((r) => r.stockKg)).toEqual([1000, 1000])
  })
})

describe('where a material came from', () => {
  it('adds up each vendor, biggest first, with the average price paid', () => {
    const d = empty()
    d.parties.push({ ...base, id: 'v2', kind: 'vendor', name: 'Suresh', phone: null, place: null, notes: null })
    d.loads.push(load('A', 'sorted', 400, 100), load('B', 'sorted', 300, 100), { ...load('C', 'sorted', 200, 100), party_id: 'v2' })
    d.load_lines.push(line('a', 'A', 'iron', 250), line('b', 'B', 'iron', 50), line('c', 'C', 'iron', 200), line('x', 'A', 'copper', 50))
    d.load_line_prices.push({ ...base, id: 'a', load_line_id: 'a', rate_per_kg: 30 })
    const s = sourcesFor(d, 'iron')
    expect(s.map((r) => [r.partyId, r.kg, r.loads])).toEqual([
      ['v1', 300, 2],
      ['v2', 200, 1],
    ])
    expect(s[0]!.share).toBeCloseTo(0.6)
    expect(s[0]!.avgRate).toBe(30) // only the priced 250 kg count
    expect(s[1]!.avgRate).toBeNull()
  })
})

describe('adding stock that is already in the godown', () => {
  it('adds the kg, and its rate counts towards the average cost', () => {
    const d = empty()
    d.loads.push(load('L', 'sorted', 1100, 100))
    d.load_lines.push(line('a', 'L', 'iron', 1000))
    d.load_line_prices.push({ ...base, id: 'a', load_line_id: 'a', rate_per_kg: 30 })
    d.stock_adjustments.push({ ...base, id: 'o', material_id: 'iron', date: '2026-11-01', delta_kg: 1000, reason: 'Opening stock', rate_per_kg: 20 })
    const s = ledger(d).stock.get('iron')!
    expect(s.stockKg).toBe(2000)
    expect(s.avgCost).toBe(25)
    expect(s.value).toBe(50000)
  })

  it('without a rate it keeps the current average cost', () => {
    const d = empty()
    d.loads.push(load('L', 'sorted', 1100, 100))
    d.load_lines.push(line('a', 'L', 'iron', 1000))
    d.load_line_prices.push({ ...base, id: 'a', load_line_id: 'a', rate_per_kg: 30 })
    d.stock_adjustments.push({ ...base, id: 'o', material_id: 'iron', date: '2026-12-02', delta_kg: 500, reason: null })
    expect(ledger(d).stock.get('iron')!.avgCost).toBe(30)
  })
})
