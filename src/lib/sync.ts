// Two-way sync between the phone (db.ts) and Supabase.
//   push: upload queued local changes, table by table in dependency order.
//   pull: download rows changed on the server since the last pull.
// Safe to call any time; it does nothing offline or without a cloud.

import { useSyncExternalStore } from 'react'
import type { Table } from 'dexie'
import { db, getMeta, setMeta, setWriteListener } from './db'
import { ALL_TABLES, PRIMARY_KEY, type TableName } from './model'
import { announce } from './push'
import { supabase } from './supabase'

export type SyncState = 'local' | 'offline' | 'syncing' | 'synced' | 'error'
export interface SyncStatus {
  state: SyncState
  pending: number
  failed: number
  lastSyncAt: string | null
  message?: string
}

let status: SyncStatus = { state: supabase ? 'offline' : 'local', pending: 0, failed: 0, lastSyncAt: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<SyncStatus>) => {
  status = { ...status, ...patch }
  listeners.forEach((l) => l())
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

/** Tables a phone uploads. The team list is changed only through the owner's server function. */
const PUSH_TABLES = ALL_TABLES.filter((t) => t !== 'profiles')

const toServer = (table: TableName, row: Record<string, unknown>) => {
  const { updated_at: _u, ...rest } = row
  if (PRIMARY_KEY[table]) delete rest.id
  return rest
}

const fromServer = (table: TableName, row: Record<string, unknown>) => {
  const pk = PRIMARY_KEY[table]
  return pk ? { ...row, id: row[pk] } : row
}

const isNetworkError = (e: unknown) => e instanceof TypeError || /fetch|network|Failed to fetch|Load failed/i.test(String((e as Error)?.message ?? e))

async function push(): Promise<boolean> {
  if (!supabase) return true
  const queued = await db.outbox.orderBy('seq').toArray()
  if (!queued.length) return true
  const uploaded: { table: string; row: Record<string, unknown> }[] = []

  for (const table of PUSH_TABLES) {
    const mine = queued.filter((q) => q.table === table)
    if (!mine.length) continue
    const ids = [...new Set(mine.map((q) => q.rowId))]
    const rows = (await db.t(table).bulkGet(ids)).filter(Boolean) as unknown as Record<string, unknown>[]
    const onConflict = PRIMARY_KEY[table] ?? 'id'

    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200)
      let error: { code?: string; message: string } | null = null
      try {
        ;({ error } = await supabase.from(table).upsert(
          chunk.map((r) => toServer(table, r)),
          { onConflict },
        ))
      } catch (e) {
        if (isNetworkError(e)) return false
        throw e
      }
      const chunkIds = new Set(chunk.map((r) => r.id as string))
      const seqs = mine.filter((q) => chunkIds.has(q.rowId)).map((q) => q.seq!)
      if (error) {
        if (isNetworkError(error)) return false
        // Rejected by the server (permission or invalid data): keep a record and
        // move on, so one bad row never blocks everything else.
        await db.failed.bulkAdd([...chunkIds].map((rowId) => ({ table, rowId, error: error!.message, at: new Date().toISOString() })))
      } else uploaded.push(...chunk.map((row) => ({ table, row })))
      await db.outbox.bulkDelete(seqs)
    }
  }
  // Rows queued for tables this phone does not upload.
  const leftovers = await db.outbox.where('table').noneOf(PUSH_TABLES).primaryKeys()
  await db.outbox.bulkDelete(leftovers as number[])
  // Tell the rest of the team about new entries (after every table is up, so a load arrives with its lines).
  if (uploaded.length) void announce(uploaded)
  return true
}

async function pull(): Promise<boolean> {
  if (!supabase) return true
  const since = (await getMeta<Record<string, string>>('pulledUntil')) ?? {}
  for (const table of ALL_TABLES) {
    let cursor = since[table] ?? '1970-01-01T00:00:00Z'
    for (;;) {
      let data: Record<string, unknown>[] | null = null
      let error: { message: string } | null = null
      try {
        ;({ data, error } = await supabase.from(table).select('*').gt('updated_at', cursor).order('updated_at').limit(1000))
      } catch (e) {
        if (isNetworkError(e)) return false
        throw e
      }
      if (error) {
        if (isNetworkError(error)) return false
        throw new Error(`${table}: ${error.message}`)
      }
      if (!data?.length) break
      // Never overwrite a row that has local changes still waiting to upload.
      const pendingIds = new Set((await db.outbox.where('table').equals(table).toArray()).map((q) => q.rowId))
      const rows = data.map((r) => fromServer(table, r)).filter((r) => !pendingIds.has(r.id as string))
      await (db.t(table) as unknown as Table<Record<string, unknown>, string>).bulkPut(rows)
      cursor = data[data.length - 1]!.updated_at as string
      since[table] = cursor
      await setMeta('pulledUntil', since)
      if (data.length < 1000) break
    }
  }
  return true
}

let running: Promise<void> | null = null
let again = false

/** Push then pull. Concurrent calls are merged into one extra run. */
export function syncNow(): Promise<void> {
  if (!supabase) return refreshCounts()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        set({ state: 'offline' })
        break
      }
      set({ state: 'syncing' })
      try {
        const ok = (await push()) && (await pull())
        set(ok ? { state: 'synced', lastSyncAt: new Date().toISOString(), message: undefined } : { state: 'offline' })
      } catch (e) {
        set({ state: 'error', message: (e as Error).message })
      }
      await refreshCounts()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

async function refreshCounts() {
  set({ pending: await db.outbox.count(), failed: await db.failed.count() })
}

let started = false
/** Start background sync: on every save, when signal returns, and every minute. */
export function startSync() {
  if (started) return
  started = true
  let timer: ReturnType<typeof setTimeout> | undefined
  setWriteListener(() => {
    void refreshCounts()
    clearTimeout(timer)
    timer = setTimeout(() => void syncNow(), 400)
  })
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncNow())
    window.addEventListener('offline', () => set({ state: supabase ? 'offline' : 'local' }))
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void syncNow()
    })
    setInterval(() => void syncNow(), 60_000)
  }
  void syncNow()
}

/** Forget the pull position so the next sync downloads everything again. */
export async function resetPull() {
  await setMeta('pulledUntil', {})
}
