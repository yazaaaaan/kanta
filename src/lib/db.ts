// The phone's own copy of the data (IndexedDB via Dexie). Every screen reads
// from here, so the app works the same with or without signal. Writes go here
// first and into the outbox; sync.ts uploads the outbox when online.

import Dexie, { type Table } from 'dexie'
import { ALL_TABLES, type Base, type TableName, type Tables } from './model'

export interface OutboxEntry {
  seq?: number
  table: TableName
  rowId: string
  queuedAt: string
}

export interface FailedEntry {
  seq?: number
  table: TableName
  rowId: string
  error: string
  at: string
}

export interface Meta {
  key: string
  value: unknown
}

type TableMap = { [K in TableName]: Table<Tables[K], string> }

class KantaDB extends Dexie {
  outbox!: Table<OutboxEntry, number>
  failed!: Table<FailedEntry, number>
  meta!: Table<Meta, string>

  constructor(name = 'kanta') {
    super(name)
    const stores: Record<string, string> = {
      outbox: '++seq, table, rowId',
      failed: '++seq',
      meta: 'key',
    }
    for (const t of ALL_TABLES) stores[t] = 'id, updated_at'
    this.version(1).stores(stores)
  }

  t<K extends TableName>(name: K): TableMap[K] {
    return this.table(name) as unknown as TableMap[K]
  }
}

export let db = new KantaDB()

/** Tests use a fresh database each time. */
export function useTestDb(name: string) {
  db = new KantaDB(name)
  return db
}

export const uuid = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()

let onWrite: (() => void) | null = null
/** sync.ts registers itself here so every save triggers an upload attempt. */
export function setWriteListener(fn: () => void) {
  onWrite = fn
}

/** Insert or update rows locally and queue them for upload, in one transaction. */
export async function save<K extends TableName>(table: K, rows: Tables[K] | Tables[K][]) {
  const list = Array.isArray(rows) ? rows : [rows]
  const stamp = nowIso()
  await db.transaction('rw', [db.t(table), db.outbox], async () => {
    for (const row of list) {
      const r = { ...row, updated_at: stamp } as Tables[K]
      await db.t(table).put(r as never)
      await db.outbox.add({ table, rowId: r.id, queuedAt: stamp })
    }
  })
  onWrite?.()
}

/** Save several tables at once (e.g. a load and its lines) atomically. */
export async function saveMany(batch: { [K in TableName]?: Tables[K][] }) {
  const stamp = nowIso()
  const names = Object.keys(batch) as TableName[]
  await db.transaction('rw', [...names.map((n) => db.t(n)), db.outbox], async () => {
    for (const n of names) {
      for (const row of batch[n] ?? []) {
        await db.t(n).put({ ...row, updated_at: stamp } as never)
        await db.outbox.add({ table: n, rowId: row.id, queuedAt: stamp })
      }
    }
  })
  onWrite?.()
}

/** Soft delete: kept with deleted_at so other phones learn about it. */
export async function remove<K extends TableName>(table: K, ids: string[]) {
  const stamp = nowIso()
  await db.transaction('rw', [db.t(table), db.outbox], async () => {
    for (const id of ids) {
      const row = (await db.t(table).get(id)) as Base | undefined
      if (!row) continue
      await db.t(table).put({ ...row, deleted_at: stamp, updated_at: stamp } as never)
      await db.outbox.add({ table, rowId: id, queuedAt: stamp })
    }
  })
  onWrite?.()
}

/** A new row with the shared columns filled in. */
export function newRow<T extends Base>(fields: Omit<T, keyof Base> & { id?: string }): T {
  const t = nowIso()
  return { id: fields.id ?? uuid(), created_at: t, updated_at: t, deleted_at: null, ...fields } as T
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}
export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

/** Wipe everything on this phone (sign-out or switching business). */
export async function clearLocal() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
  })
}
