// Tells everyone else on the team when something new is added: a load, a sale, a payment, a rate,
// a material or a party. The phone that saved the entry calls this after uploading it.
//
// Checks: the caller is an active member, and every entry was created by the caller (so nobody can
// send alerts about someone else's work). Payments and rates go only to owners and admins, because
// staff never see money. Devices that have unsubscribed (404/410) are removed.

import { createClient } from '@supabase/supabase-js'
import * as webpush from 'web-push'
import { SITE_URL, SUPABASE_URL, VAPID_PUBLIC_KEY } from '../lib/config.js'

type Table = 'loads' | 'sales' | 'payments' | 'rates' | 'materials' | 'parties'
const TABLES: Table[] = ['loads', 'sales', 'payments', 'rates', 'materials', 'parties']
const MONEY: Table[] = ['payments', 'rates']

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const kg = (n: number) => `${Math.round(n).toLocaleString('en-IN')} kg`
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export default async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY
  if (!serviceKey || !vapidPrivate) return json(503, { error: 'Notifications are not configured (SUPABASE_SERVICE_ROLE_KEY, VAPID_PRIVATE_KEY).' })
  webpush.setVapidDetails(SITE_URL, VAPID_PUBLIC_KEY, vapidPrivate)
  const admin = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: caller } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!caller.user) return json(401, { error: 'Not signed in' })
  const { data: me } = await admin.from('profiles').select('display_name, active, business_id').eq('id', caller.user.id).maybeSingle()
  if (!me?.active) return json(403, { error: 'Not a member' })

  let items: { table: Table; id: string }[]
  try {
    const body = (await req.json()) as { items?: { table: Table; id: string }[] }
    items = (body.items ?? []).filter((i) => TABLES.includes(i.table) && typeof i.id === 'string').slice(0, 20)
  } catch {
    return json(400, { error: 'Bad request' })
  }
  if (!items.length) return json(200, { sent: 0 })

  const name = me.display_name || 'Someone'
  const partyName = async (id: string) => (await admin.from('parties').select('name').eq('id', id).maybeSingle()).data?.name ?? '—'
  const materialNames = async (ids: string[]) => {
    if (!ids.length) return ''
    const { data } = await admin
      .from('materials')
      .select('name')
      .in('id', [...new Set(ids)])
    return (data ?? []).map((m) => m.name).join(', ')
  }

  // Build one message per entry.
  const messages: { money: boolean; title: string; body: string; url: string; tag: string }[] = []
  for (const { table, id } of items) {
    const { data: row } = await admin.from(table).select('*').eq('id', id).maybeSingle()
    if (!row || row.deleted_at || row.created_by !== caller.user.id || row.business_id !== me.business_id) continue
    const money = MONEY.includes(table)

    if (table === 'loads') {
      const { data: lines } = await admin.from('load_lines').select('material_id').eq('load_id', id).is('deleted_at', null)
      const mats = await materialNames((lines ?? []).map((l) => l.material_id))
      const net = Number(row.gross_kg) - Number(row.tare_kg)
      messages.push({
        money,
        title: `Inward load · ${await partyName(row.party_id)}`,
        body: [kg(net), row.kind === 'mixed' ? 'mixed, to sort' : mats, `by ${name}`].filter(Boolean).join(' · '),
        url: `/inward/${id}`,
        tag: `load-${id}`,
      })
    } else if (table === 'sales') {
      const { data: lines } = await admin.from('sale_lines').select('material_id, weight_kg').eq('sale_id', id).is('deleted_at', null)
      const total = (lines ?? []).reduce((a, l) => a + Number(l.weight_kg), 0)
      const mats = await materialNames((lines ?? []).map((l) => l.material_id))
      messages.push({
        money,
        title: `Sale · ${await partyName(row.party_id)}`,
        body: [kg(total), mats, `by ${name}`].filter(Boolean).join(' · '),
        url: `/outward/${id}`,
        tag: `sale-${id}`,
      })
    } else if (table === 'payments') {
      const party = await partyName(row.party_id)
      messages.push({
        money,
        title: row.direction === 'paid' ? `Paid ${inr(row.amount)} to ${party}` : `Received ${inr(row.amount)} from ${party}`,
        body: `${row.mode} · by ${name}`,
        url: `/parties/${row.party_id}`,
        tag: `pay-${id}`,
      })
    } else if (table === 'rates') {
      const mat = await materialNames([row.material_id])
      const parts = [row.buy_rate != null && `Buy ${inr(row.buy_rate)}/kg`, row.sell_rate != null && `Sell ${inr(row.sell_rate)}/kg`].filter(Boolean)
      messages.push({ money, title: `Rate set · ${mat}`, body: [...parts, `by ${name}`].join(' · '), url: '/rates', tag: `rate-${row.material_id}` })
    } else if (table === 'materials') {
      messages.push({ money, title: `New material · ${row.name}`, body: `Added by ${name}`, url: `/stock/${id}`, tag: `mat-${id}` })
    } else if (table === 'parties') {
      const what = row.kind === 'buyer' ? 'buyer' : row.kind === 'vendor' ? 'vendor' : 'party'
      messages.push({ money, title: `New ${what} · ${row.name}`, body: `Added by ${name}`, url: `/parties/${id}`, tag: `party-${id}` })
    }
  }
  if (!messages.length) return json(200, { sent: 0 })

  // Everyone else who is active and has a device turned on.
  const { data: team } = await admin.from('profiles').select('id, role').eq('business_id', me.business_id).eq('active', true).is('deleted_at', null)
  const roleOf = new Map((team ?? []).map((p) => [p.id as string, p.role as string]))
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('endpoint, user_id, p256dh, auth')
    .in(
      'user_id',
      (team ?? []).map((p) => p.id as string),
    )
    .neq('user_id', caller.user.id)

  let sent = 0
  await Promise.all(
    (subs ?? []).map(async (s) => {
      const role = roleOf.get(s.user_id)
      if (!role) return
      const mine = messages.filter((m) => !(m.money && role === 'staff'))
      // A burst (e.g. the common materials list) becomes one alert instead of a dozen.
      const batch =
        mine.length > 3
          ? [{ money: false, title: `${mine.length} new entries`, body: `Added by ${name}`, url: '/activity', tag: `burst-${caller.user.id}` }]
          : mine
      for (const m of batch) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), {
            TTL: 60 * 60 * 24,
            urgency: 'normal',
          })
          sent++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) {
            await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
            return
          }
        }
      }
    }),
  )
  return json(200, { sent })
}
