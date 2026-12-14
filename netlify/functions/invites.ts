// Invite links.
//   create / list / revoke  — owners only (signed in).
//   peek / accept           — anyone holding a link (not signed in).
//
// An owner/admin invite is accepted with an email and a password (10+ characters); a staff invite
// with a username and a 6-digit PIN, the same logins the rest of the app uses. A link works once,
// for 7 days, and only its SHA-256 is stored.

import { createClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'
import { SUPABASE_URL } from '../lib/config.js'

type Role = 'owner' | 'admin' | 'staff'
const USERNAME_DOMAIN = 'kanta.local'
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const validRole = (r: unknown): r is Role => r === 'owner' || r === 'admin' || r === 'staff'

type Body =
  | { action: 'create'; role: Role; display_name?: string }
  | { action: 'list' }
  | { action: 'revoke'; id: string }
  | { action: 'peek'; token: string }
  | { action: 'accept'; token: string; display_name: string; login: string; password: string }

export default async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return json(503, { error: 'Invites are not configured yet (SUPABASE_SERVICE_ROLE_KEY).' })
  const admin = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return json(400, { error: 'Bad request' })
  }

  /* ── Link holder (signed out) ─────────────────────────────────────────── */
  if (body.action === 'peek' || body.action === 'accept') {
    const token = String(body.token ?? '')
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return json(404, { error: 'This invite link is not valid.' })
    const { data: inv } = await admin.from('invites').select('*').eq('token_hash', hash(token)).maybeSingle()
    if (!inv || inv.revoked_at) return json(404, { error: 'This invite link is not valid.' })
    if (inv.used_at) return json(410, { error: 'This invite link has already been used.' })
    if (Date.parse(inv.expires_at) < Date.now()) return json(410, { error: 'This invite link has expired. Ask for a new one.' })
    const { data: inviter } = await admin.from('profiles').select('display_name, role, active, business_id').eq('id', inv.created_by).maybeSingle()
    if (!inviter?.active || inviter.role !== 'owner' || inviter.business_id !== inv.business_id)
      return json(410, { error: 'This invite link is no longer valid.' })
    const { data: biz } = await admin.from('businesses').select('name').eq('id', inv.business_id).maybeSingle()

    if (body.action === 'peek')
      return json(200, { role: inv.role, display_name: inv.display_name, invited_by: inviter.display_name, business: biz?.name ?? null })

    const name = String(body.display_name ?? '').trim()
    if (!name) return json(400, { error: 'Name is required' })
    const staff = inv.role === 'staff'
    let email: string
    let username: string | null = null
    if (staff) {
      username = String(body.login ?? '')
        .trim()
        .toLowerCase()
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) return json(400, { error: 'Username: 3–32 letters, numbers, . _ -' })
      if (!/^\d{6}$/.test(String(body.password))) return json(400, { error: 'PIN must be 6 digits' })
      const { data: taken } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
      if (taken) return json(409, { error: 'That username is taken' })
      email = `${username}@${USERNAME_DOMAIN}`
    } else {
      email = String(body.login ?? '')
        .trim()
        .toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.endsWith(`@${USERNAME_DOMAIN}`)) return json(400, { error: 'Enter a valid email' })
      if (String(body.password ?? '').length < 10) return json(400, { error: 'Password: at least 10 characters' })
    }

    // Claim the link first, so two people racing on one link can't both join.
    const { data: claimed } = await admin.from('invites').update({ used_at: new Date().toISOString() }).eq('id', inv.id).is('used_at', null).select('id')
    if (!claimed?.length) return json(410, { error: 'This invite link has already been used.' })

    const release = () => admin.from('invites').update({ used_at: null }).eq('id', inv.id)
    const { data: created, error } = await admin.auth.admin.createUser({ email, password: String(body.password), email_confirm: true, user_metadata: { name } })
    if (error || !created.user) {
      await release()
      const taken = /already|registered|exists/i.test(error?.message ?? '')
      return json(taken ? 409 : 400, {
        error: taken ? 'That email already has a Kanta login. Sign in instead.' : (error?.message ?? 'Could not create the login'),
      })
    }
    const { error: pErr } = await admin
      .from('profiles')
      .insert({ id: created.user.id, display_name: name, username, role: inv.role, active: true, business_id: inv.business_id })
    if (pErr) {
      await admin.auth.admin.deleteUser(created.user.id)
      await release()
      return json(400, { error: pErr.message })
    }
    await admin.from('invites').update({ used_by: created.user.id }).eq('id', inv.id)
    return json(200, { ok: true, login: staff ? username : email })
  }

  /* ── Owners (signed in) ───────────────────────────────────────────────── */
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: caller } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!caller.user) return json(401, { error: 'Not signed in' })
  const { data: me } = await admin.from('profiles').select('role, active, business_id').eq('id', caller.user.id).maybeSingle()
  if (!me?.active || me.role !== 'owner') return json(403, { error: 'Only an owner can invite people' })

  if (body.action === 'create') {
    if (!validRole(body.role)) return json(400, { error: 'Role must be owner, admin or staff' })
    const raw = randomBytes(24).toString('base64url')
    const name = String(body.display_name ?? '').trim() || null
    const { data, error } = await admin
      .from('invites')
      .insert({ token_hash: hash(raw), role: body.role, display_name: name, created_by: caller.user.id, business_id: me.business_id })
      .select('id, role, display_name, created_at, expires_at')
      .single()
    if (error) return json(400, { error: error.message })
    return json(200, { invite: data, token: raw })
  }

  if (body.action === 'list') {
    const { data } = await admin
      .from('invites')
      .select('id, role, display_name, created_at, expires_at, used_at, revoked_at, created_by')
      .eq('business_id', me.business_id)
      .is('used_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
    return json(200, { invites: data ?? [] })
  }

  if (body.action === 'revoke') {
    await admin.from('invites').update({ revoked_at: new Date().toISOString() }).eq('id', body.id).eq('business_id', me.business_id).is('used_at', null)
    return json(200, { ok: true })
  }

  return json(400, { error: 'Unknown action' })
}
