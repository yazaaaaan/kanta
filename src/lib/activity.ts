import { useMemo, useSyncExternalStore } from 'react'
import { materialName, useBooks } from './data'
import * as f from './format'
import { useT } from './i18n'
import { useSession } from './session'

export type ActivityKind = 'in' | 'out' | 'pay' | 'rate' | 'material' | 'party'
export interface ActivityItem {
  key: string
  kind: ActivityKind
  at: string
  /** When the server last stamped it (≈ when it reached this phone). */
  arrived: string
  /** Who added it; null when it is mine (or not uploaded yet). */
  by: string | null
  title: string
  sub: string
  to: string
}

const DAYS = 30

/** Everything added in the last 30 days, newest first. Money items only for people who can see money. */
export function useActivity(): ActivityItem[] {
  const b = useBooks()
  const { t, lang } = useT()
  const { me, canSeeMoney } = useSession()

  return useMemo(() => {
    const since = new Date(Date.now() - DAYS * 86400_000).toISOString()
    const who = (id?: string | null) => (id && id !== me?.id ? (b.data.profiles.find((p) => p.id === id)?.display_name ?? t('someone')) : null)
    const party = (id: string) => b.partyById.get(id)?.name ?? '—'
    const mat = (id: string) => {
      const m = b.materialById.get(id)
      return m ? materialName(m, lang) : '—'
    }
    const live = <T extends { deleted_at: string | null; created_at: string }>(xs: T[]) => xs.filter((x) => !x.deleted_at && x.created_at >= since)
    const items: ActivityItem[] = []

    for (const l of live(b.data.loads)) {
      const lines = b.data.load_lines.filter((x) => x.load_id === l.id && !x.deleted_at)
      items.push({
        key: `load-${l.id}`,
        kind: 'in',
        at: l.created_at,
        arrived: l.updated_at,
        by: who(l.created_by),
        title: `${t('inward')} · ${party(l.party_id)}`,
        sub: [
          f.weight(Number(l.gross_kg) - Number(l.tare_kg), lang),
          l.kind === 'mixed' ? t('waitingSort') : [...new Set(lines.map((x) => mat(x.material_id)))].join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
        to: `/inward/${l.id}`,
      })
    }
    for (const s of live(b.data.sales)) {
      const lines = b.data.sale_lines.filter((x) => x.sale_id === s.id && !x.deleted_at)
      items.push({
        key: `sale-${s.id}`,
        kind: 'out',
        at: s.created_at,
        arrived: s.updated_at,
        by: who(s.created_by),
        title: `${t('outward')} · ${party(s.party_id)}`,
        sub: [
          f.weight(
            lines.reduce((a, x) => a + Number(x.weight_kg), 0),
            lang,
          ),
          [...new Set(lines.map((x) => mat(x.material_id)))].join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
        to: `/outward/${s.id}`,
      })
    }
    if (canSeeMoney) {
      for (const p of live(b.data.payments)) {
        items.push({
          key: `pay-${p.id}`,
          kind: 'pay',
          at: p.created_at,
          arrived: p.updated_at,
          by: who(p.created_by),
          title: `${t(p.direction === 'paid' ? 'paidTo' : 'receivedFrom')} ${party(p.party_id)}`,
          sub: f.inr(Number(p.amount), lang),
          to: `/parties/${p.party_id}`,
        })
      }
      for (const r of live(b.data.rates)) {
        items.push({
          key: `rate-${r.id}`,
          kind: 'rate',
          at: r.created_at,
          arrived: r.updated_at,
          by: who(r.created_by),
          title: `${t('rateSetFor')} ${mat(r.material_id)}`,
          sub: [
            r.buy_rate != null && `${t('buy')} ${f.rate(Number(r.buy_rate), lang)}`,
            r.sell_rate != null && `${t('sell')} ${f.rate(Number(r.sell_rate), lang)}`,
          ]
            .filter(Boolean)
            .join(' · '),
          to: '/rates',
        })
      }
    }
    for (const m of live(b.data.materials)) {
      items.push({
        key: `mat-${m.id}`,
        kind: 'material',
        at: m.created_at,
        arrived: m.updated_at,
        by: who(m.created_by),
        title: `${t('newMaterialAdded')} · ${materialName(m, lang)}`,
        sub: '',
        to: `/stock/${m.id}`,
      })
    }
    for (const p of live(b.data.parties)) {
      items.push({
        key: `party-${p.id}`,
        kind: 'party',
        at: p.created_at,
        arrived: p.updated_at,
        by: who(p.created_by),
        title: `${t('newPartyAdded')} · ${p.name}`,
        sub: p.place ?? '',
        to: `/parties/${p.id}`,
      })
    }
    return items.sort((a, c) => c.at.localeCompare(a.at)).slice(0, 150)
  }, [b, t, lang, me?.id, canSeeMoney])
}

/* ── What I have seen, per person, per phone ────────────────────────────
   Tracked by entry, not by time: an entry made offline arrives hours after it
   was created and must still count as new. A phone that never opened the list
   starts from "now", so it doesn't show a month of old entries as new. */
const listeners = new Set<() => void>()
const KEY = (userId: string) => `kanta.seen.${userId}`
interface Seen {
  since: string
  keys: string[]
}
const cache = new Map<string, Seen>()

function read(userId: string): Seen {
  const hit = cache.get(userId)
  if (hit) return hit
  let v: Seen | null = null
  try {
    v = JSON.parse(localStorage.getItem(KEY(userId)) ?? 'null') as Seen | null
  } catch {
    v = null
  }
  if (!v) {
    v = { since: new Date().toISOString(), keys: [] }
    localStorage.setItem(KEY(userId), JSON.stringify(v))
  }
  cache.set(userId, v)
  return v
}

export function markSeen(userId: string, keys: string[]) {
  const cur = read(userId)
  const next = { since: cur.since, keys: [...new Set([...cur.keys, ...keys])].slice(-2000) }
  cache.set(userId, next)
  localStorage.setItem(KEY(userId), JSON.stringify(next))
  listeners.forEach((l) => l())
}

export function useSeen(userId: string | undefined): Seen | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => (userId ? read(userId) : null),
  )
}

/** Entries added by other people that I have not seen yet. */
export function useUnseen() {
  const { me } = useSession()
  const items = useActivity()
  const seen = useSeen(me?.id)
  return useMemo(() => {
    if (!seen) return []
    const keys = new Set(seen.keys)
    // "since" is compared with arrival on this phone (updated_at is stamped by the server), so offline entries count.
    return items.filter((i) => i.by && !keys.has(i.key) && i.arrived > seen.since)
  }, [items, seen])
}
