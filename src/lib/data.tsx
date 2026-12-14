// Live view of everything on this phone. Re-renders when anything changes,
// whether the change was typed here or arrived through sync.

import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { ledger, partyBalances, type Data } from './calc'
import { db } from './db'
import type { Material, Party, Profile } from './model'

export interface AppData extends Data {
  profiles: Profile[]
}

const EMPTY: AppData = {
  profiles: [],
  materials: [],
  parties: [],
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
}

export function useData(): { data: AppData; loading: boolean } {
  const data = useLiveQuery(async () => {
    const out = {} as Record<string, unknown[]>
    await db.transaction('r', db.tables, async () => {
      for (const k of Object.keys(EMPTY)) out[k] = await db.table(k).toArray()
    })
    return out as unknown as AppData
  }, [])
  return { data: data ?? EMPTY, loading: data === undefined }
}

function computeBooks(data: AppData, loading: boolean) {
  const l = ledger(data)
  const balances = partyBalances(data, l)
  const materials = data.materials.filter((m) => !m.deleted_at).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
  const parties = data.parties.filter((p) => !p.deleted_at).sort((a, b) => a.name.localeCompare(b.name))
  const materialById = new Map(data.materials.map((m) => [m.id, m]))
  const partyById = new Map(data.parties.map((p) => [p.id, p]))
  return { data, loading, ledger: l, balances, materials, parties, materialById, partyById }
}

const BooksCtx = createContext<ReturnType<typeof computeBooks> | null>(null)

/** Reads the phone's data once, works out stock, costs and dues once per change,
 *  and shows its children only after the first read, so no screen ever flashes zeros. */
export function BooksProvider({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { data, loading } = useData()
  const books = useMemo(() => computeBooks(data, loading), [data, loading])
  if (loading) return <>{fallback}</>
  return <BooksCtx.Provider value={books}>{children}</BooksCtx.Provider>
}

/** Data plus every derived figure. */
export function useBooks() {
  const v = useContext(BooksCtx)
  if (!v) throw new Error('useBooks outside BooksProvider')
  return v
}

export type Books = ReturnType<typeof useBooks>

export const materialName = (m: Material | undefined, lang: 'en' | 'hi') => (!m ? '—' : lang === 'hi' && m.name_hi ? m.name_hi : m.name)

export const partyName = (p: Party | undefined) => p?.name ?? '—'
