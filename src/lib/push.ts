import { getMeta, setMeta } from './db'
import { platform } from './install'
import { supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID

function urlBase64ToUint8Array(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export function deviceLabel() {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /CriOS|Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser'
  const p = platform()
  const os =
    p === 'ios' ? (/iPad/.test(ua) ? 'iPad' : 'iPhone') : p === 'android' ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computer'
  const app = matchMedia('(display-mode: standalone)').matches ? ' (app)' : ''
  return `${browser} on ${os}${app}`
}

async function registration() {
  return navigator.serviceWorker.ready
}

/** This device's current subscription, if notifications are on here. */
export async function currentSubscription() {
  if (!pushSupported()) return null
  return (await registration()).pushManager.getSubscription()
}

async function saveSubscription(sub: PushSubscription) {
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error } = await supabase!
    .from('push_subscriptions')
    .upsert(
      { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceLabel(), last_seen_at: new Date().toISOString() },
      { onConflict: 'endpoint' },
    )
  if (error) throw new Error(error.message)
}

/** Ask permission and turn notifications on for this device. Returns an error message, or null. */
export async function enablePush(): Promise<string | null> {
  if (!supabase || !pushSupported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  try {
    const reg = await registration()
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID!) }))
    await saveSubscription(sub)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

/** Keep this device's row fresh (and re-create it if the browser rotated the subscription). */
export async function touchPush() {
  try {
    const sub = await currentSubscription()
    if (sub && Notification.permission === 'granted') await saveSubscription(sub)
  } catch {
    /* offline or signed out: try again next time */
  }
}

export interface Device {
  endpoint: string
  device: string | null
  last_seen_at: string
}
export async function myDevices(): Promise<Device[]> {
  if (!supabase) return []
  const { data } = await supabase.from('push_subscriptions').select('endpoint, device, last_seen_at').order('last_seen_at', { ascending: false })
  return (data ?? []) as Device[]
}

/* ── Telling the team about new entries ─────────────────────────────────── */
export const NOTIFY_TABLES = ['loads', 'sales', 'payments', 'rates', 'materials', 'parties'] as const
type NotifyTable = (typeof NOTIFY_TABLES)[number]
const FRESH_MS = 48 * 3600_000

/**
 * Called after rows were uploaded. Entries created on this phone in the last two days that the team has not
 * been told about yet go to the notify function once. Edits to older entries never alert anyone.
 */
export async function announce(rows: { table: string; row: Record<string, unknown> }[]) {
  if (!supabase) return
  const told = new Set((await getMeta<string[]>('announced')) ?? [])
  const { data: s } = await supabase.auth.getSession()
  const me = s.session?.user.id
  const token = s.session?.access_token
  if (!me || !token) return
  const fresh = rows.filter(
    ({ table, row }) =>
      (NOTIFY_TABLES as readonly string[]).includes(table) &&
      !told.has(row.id as string) &&
      !row.deleted_at &&
      (row.created_by == null || row.created_by === me) &&
      Date.now() - Date.parse(row.created_at as string) < FRESH_MS,
  )
  if (!fresh.length) return
  // Remember first, so a slow or failed call never causes a second alert.
  const ids = fresh.map((f) => f.row.id as string)
  await setMeta('announced', [...told, ...ids].slice(-1000))
  try {
    for (let i = 0; i < fresh.length; i += 20) {
      await fetch('/.netlify/functions/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ items: fresh.slice(i, i + 20).map((f) => ({ table: f.table as NotifyTable, id: f.row.id })) }),
      })
    }
  } catch {
    /* alerts are best-effort; the in-app activity list still shows everything */
  }
}
