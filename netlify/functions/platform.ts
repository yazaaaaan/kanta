// New businesses: requests, approval, and invites by email.
//
//   POST JSON (signed in)
//     submitted                 applicant: tell the approver about my request (rate-limited)
//     whoami                    is the caller the platform owner (APPROVER_EMAIL)?
//     list | approve | reject | invite | uninvite | announce   platform owner only (announce: app update alert to every device)
//   GET  ?t=<token>             the page the approval email links to: details + Approve / Reject
//   POST form t=<token>&decision=approve|reject        the buttons on that page
//
// A link opens a page with buttons instead of acting on GET, because mail scanners open links.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'
import { SITE_URL, SUPABASE_URL, VAPID_PUBLIC_KEY } from '../lib/config.js'
import { approverEmail, approverEmails, esc, mailHtml, mailReady, sendMail } from '../lib/mail.js'

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const page = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · Kanta</title>
<style>body{margin:0;background:#f1f4f7;color:#121a25;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:440px;margin:0 auto;padding:32px 20px}
.brand{font-weight:800;font-size:18px;margin-bottom:20px}.card{background:#fff;border:1px solid #d9e0e7;border-radius:16px;padding:20px}h1{font-size:24px;line-height:1.15;margin:0 0 8px}
dl{margin:16px 0 0;display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:15px}dt{color:#5b6878}dd{margin:0;word-break:break-word}
.row{display:flex;gap:10px;margin-top:20px}button{flex:1;min-height:48px;border-radius:12px;font:600 16px system-ui;cursor:pointer;border:1px solid #d9e0e7;background:#fff;color:#121a25}
button.ok{background:#016390;border-color:#016390;color:#fff}p.muted{color:#5b6878;font-size:14px}</style></head>
<body><main><div class="brand">Kanta</div><div class="card">${body}</div></main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } },
  )

interface Req {
  id: string
  user_id: string
  email: string | null
  business_name: string
  kind: string | null
  business_phone: string | null
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
  gstin: string | null
  owner_name: string
  owner_phone: string | null
  status: 'pending' | 'approved' | 'rejected'
  notified_at: string | null
  created_at: string
}

function details(r: Req) {
  const rows: [string, string | null][] = [
    ['Business', r.business_name],
    ['Type', r.kind],
    ['Owner', r.owner_name],
    ['Email', r.email],
    ['Owner phone', r.owner_phone],
    ['Business phone', r.business_phone],
    ['Address', [r.address, r.city, r.state, r.pincode].filter(Boolean).join(', ') || null],
    ['GSTIN', r.gstin],
  ]
  return `<dl>${rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
    .join('')}</dl>`
}

async function decide(admin: SupabaseClient, r: Req, decision: 'approve' | 'reject') {
  if (r.status !== 'pending') return r.status
  if (decision === 'approve') {
    const { error } = await admin.rpc('approve_business_request', { p_id: r.id })
    if (error) throw new Error(error.message)
  } else {
    await admin.from('business_requests').update({ status: 'rejected', decided_at: new Date().toISOString(), token_hash: null }).eq('id', r.id)
  }
  if (r.email) {
    const ok = decision === 'approve'
    await sendMail(
      r.email,
      ok ? `${r.business_name} is ready on Kanta` : `Your Kanta request for ${r.business_name}`,
      mailHtml(
        ok ? 'Your business is approved' : 'Your request was not approved',
        ok
          ? `<p>${esc(r.business_name)} is set up on Kanta and you are its owner. Open the app and sign in to start.</p>`
          : `<p>Your request to set up ${esc(r.business_name)} on Kanta was not approved. If you think this is a mistake, reply to this email.</p>`,
        ok ? { href: SITE_URL, label: 'Open Kanta' } : undefined,
      ),
      ok ? `${r.business_name} is approved on Kanta. Open ${SITE_URL} and sign in.` : `Your request to set up ${r.business_name} on Kanta was not approved.`,
    )
  }
  return decision === 'approve' ? 'approved' : 'rejected'
}

export default async (req: Request) => {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return json(503, { error: 'Not configured yet (SUPABASE_SERVICE_ROLE_KEY).' })
  const admin = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const url = new URL(req.url)
  const contentType = req.headers.get('content-type') ?? ''

  /* ── The approval page (from the email link) ─────────────────────────── */
  if (req.method === 'GET' || contentType.includes('application/x-www-form-urlencoded')) {
    let token = url.searchParams.get('t') ?? ''
    let decision: string | null = null
    if (req.method === 'POST') {
      const form = new URLSearchParams(await req.text())
      token = form.get('t') ?? ''
      decision = form.get('decision')
    }
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return page('Link not valid', '<h1>This link is not valid</h1>', 404)
    const { data: r } = await admin.from('business_requests').select('*').eq('token_hash', hash(token)).maybeSingle<Req>()
    if (!r)
      return page(
        'Already handled',
        '<h1>Already handled</h1><p class="muted">This request was already approved or rejected, or the link was replaced by a newer one.</p>',
        410,
      )

    if (decision === 'approve' || decision === 'reject') {
      try {
        const result = await decide(admin, r, decision)
        return page(
          result === 'approved' ? 'Approved' : 'Rejected',
          `<h1>${result === 'approved' ? 'Approved' : 'Rejected'}</h1><p>${esc(r.business_name)} ${result === 'approved' ? 'is set up, and ' + esc(r.owner_name) + ' is its owner.' : 'was not approved.'}</p><p class="muted">${r.email ? 'We emailed ' + esc(r.email) + '.' : ''}</p>`,
        )
      } catch (e) {
        return page('Could not approve', `<h1>Could not approve</h1><p class="muted">${esc((e as Error).message)}</p>`, 400)
      }
    }
    return page(
      'New business',
      `<h1>Approve this business?</h1><p class="muted">Someone asked to set up a business on Kanta.</p>${details(r)}
<form method="post" class="row"><input type="hidden" name="t" value="${esc(token)}">
<button name="decision" value="reject">Reject</button><button class="ok" name="decision" value="approve">Approve</button></form>`,
    )
  }

  if (req.method !== 'POST') return json(405, { error: 'POST only' })

  /* ── Signed-in calls ──────────────────────────────────────────────────── */
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: caller } = bearer ? await admin.auth.getUser(bearer) : { data: { user: null } }
  if (!caller.user) return json(401, { error: 'Not signed in' })
  const callerEmail = (caller.user.email ?? '').toLowerCase()
  const approvers = approverEmails()
  const isPlatform = approvers.includes(callerEmail) && !!caller.user.email_confirmed_at
  if (!isPlatform)
    console.log(
      `platform check: approvers set=${approvers.length} (${approvers.map((e) => e.replace(/^(.{2}).*(@.*)$/, '$1…$2')).join(', ')}), caller=${callerEmail.replace(/^(.{2}).*(@.*)$/, '$1…$2')}, confirmed=${!!caller.user.email_confirmed_at}, gmailUser=${!!process.env.GMAIL_USER}`,
    )

  let body: { action?: string; id?: string; email?: string; title?: string; body?: string; release?: string }
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Bad request' })
  }

  if (body.action === 'whoami') return json(200, { platform: isPlatform, mail: mailReady() })

  if (body.action === 'submitted') {
    const { data: r } = await admin.from('business_requests').select('*').eq('user_id', caller.user.id).maybeSingle<Req>()
    if (!r || r.status !== 'pending') return json(200, { status: r?.status ?? null })
    if (r.notified_at && Date.now() - Date.parse(r.notified_at) < 10 * 60_000) return json(200, { status: 'pending', emailed: true })
    const raw = randomBytes(24).toString('base64url')
    await admin
      .from('business_requests')
      .update({ token_hash: hash(raw), notified_at: new Date().toISOString() })
      .eq('id', r.id)
    const link = `${SITE_URL}/.netlify/functions/platform?t=${raw}`
    const to = approverEmail()
    const emailed = to
      ? await sendMail(
          to,
          `New business on Kanta: ${r.business_name}`,
          mailHtml('A new business wants to join Kanta', `<p>${esc(r.owner_name)} asked to set up <b>${esc(r.business_name)}</b>.</p>${details(r)}`, {
            href: link,
            label: 'Review and approve',
          }),
          `${r.owner_name} asked to set up ${r.business_name} on Kanta. Review: ${link}`,
        )
      : false
    return json(200, { status: 'pending', emailed })
  }

  if (!isPlatform) return json(403, { error: 'Only the Kanta owner can do this' })

  if (body.action === 'list') {
    const [{ data: requests }, { data: invites }] = await Promise.all([
      admin.from('business_requests').select('*').eq('status', 'pending').order('created_at', { ascending: false }),
      admin.from('business_preapprovals').select('email, invited_at').is('used_at', null).order('invited_at', { ascending: false }),
    ])
    return json(200, { requests: requests ?? [], invites: invites ?? [], mail: mailReady() })
  }

  if (body.action === 'approve' || body.action === 'reject') {
    const { data: r } = await admin
      .from('business_requests')
      .select('*')
      .eq('id', body.id ?? '')
      .maybeSingle<Req>()
    if (!r) return json(404, { error: 'Not found' })
    try {
      return json(200, { status: await decide(admin, r, body.action) })
    } catch (e) {
      return json(400, { error: (e as Error).message })
    }
  }

  if (body.action === 'invite') {
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: 'Enter a valid email' })
    const { error } = await admin.from('business_preapprovals').upsert({ email, invited_at: new Date().toISOString(), used_at: null, used_by: null })
    if (error) return json(400, { error: error.message })
    // Already asked and waiting? Approve that request now.
    const { data: users } = await admin.from('business_requests').select('*').eq('status', 'pending').ilike('email', email)
    for (const r of (users ?? []) as Req[]) await decide(admin, r, 'approve')
    const emailed = await sendMail(
      email,
      'You are invited to set up your business on Kanta',
      mailHtml(
        'Set up your business on Kanta',
        `<p>You're invited to run your scrap godown on Kanta: inward and outward weights, stock, rates, dues and growth, on your phone.</p>
<p>Open the link, tap <b>New business? Create an account</b>, and sign up with <b>this email address</b>. Your business is set up straight away.</p>`,
        { href: SITE_URL, label: 'Set up my business' },
      ),
      `You're invited to set up your business on Kanta. Open ${SITE_URL}, tap "New business? Create an account" and sign up with this email address.`,
    )
    return json(200, { ok: true, emailed })
  }

  if (body.action === 'announce') {
    const vapidPrivate = process.env.VAPID_PRIVATE_KEY
    if (!vapidPrivate) return json(500, { error: 'Alerts are not set up' })
    const webpush = await import('web-push')
    webpush.setVapidDetails(SITE_URL, VAPID_PUBLIC_KEY, vapidPrivate)
    const title = `What's new in Kanta: ${String(body.title ?? '').slice(0, 80)}`
    const text = String(body.body ?? '').slice(0, 240)
    const msg = JSON.stringify({ title, body: text, url: '/whats-new', tag: `release-${String(body.release ?? '').slice(0, 40)}` })
    const { data: subs } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth')
    let sent = 0
    await Promise.all(
      (subs ?? []).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, msg, { TTL: 60 * 60 * 24 * 3, urgency: 'low' })
          sent++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        }
      }),
    )
    return json(200, { sent })
  }

  if (body.action === 'uninvite') {
    await admin
      .from('business_preapprovals')
      .delete()
      .eq('email', String(body.email ?? '').toLowerCase())
      .is('used_at', null)
    return json(200, { ok: true })
  }

  return json(400, { error: 'Unknown action' })
}
