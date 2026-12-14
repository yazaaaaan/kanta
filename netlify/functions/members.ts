// Owners only: add a team member (username + 6-digit PIN) as owner, admin or staff,
// change their role or name, reset their PIN, or turn their access off. Runs on the
// server with the service key, after checking that the caller is an active owner.
//
// Two rules keep the business from being locked out:
//   * nobody changes their own role or access here;
//   * the founding owner (the first owner, who set up the godown) can't be demoted or
//     switched off by a co-owner.

import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL } from '../lib/config.js'

const USERNAME_DOMAIN = 'kanta.local'

type Body =
  | { action: 'create'; display_name: string; username: string; role: Role; pin: string }
  | { action: 'update'; id: string; display_name?: string; role?: Role; pin?: string; active?: boolean }

type Role = 'owner' | 'admin' | 'staff'

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

export default async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })

  const url = SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return json(500, { error: 'Server is not configured (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).' })
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // Who is calling?
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'Not signed in' })
  const { data: caller, error: callerErr } = await admin.auth.getUser(token)
  if (callerErr || !caller.user) return json(401, { error: 'Not signed in' })
  const { data: me } = await admin.from('profiles').select('role, active, business_id').eq('id', caller.user.id).maybeSingle()
  if (!me || me.role !== 'owner' || !me.active) return json(403, { error: 'Only an owner can manage the team' })

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return json(400, { error: 'Bad request' })
  }

  const validRole = (r: unknown): r is Role => r === 'owner' || r === 'admin' || r === 'staff'
  const validPin = (p: unknown) => typeof p === 'string' && /^\d{6}$/.test(p)

  if (body.action === 'create') {
    const username = String(body.username ?? '')
      .trim()
      .toLowerCase()
    const name = String(body.display_name ?? '').trim()
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return json(400, { error: 'Username: 3–32 letters, numbers, . _ -' })
    if (!name) return json(400, { error: 'Name is required' })
    if (!validRole(body.role)) return json(400, { error: 'Role must be owner, admin or staff' })
    if (!validPin(body.pin)) return json(400, { error: 'PIN must be 6 digits' })

    const { data: taken } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
    if (taken) return json(409, { error: 'That username is taken' })

    const { data: created, error } = await admin.auth.admin.createUser({
      email: `${username}@${USERNAME_DOMAIN}`,
      password: body.pin,
      email_confirm: true,
      user_metadata: { name },
    })
    if (error || !created.user) return json(400, { error: error?.message ?? 'Could not create the login' })

    const { data: profile, error: pErr } = await admin
      .from('profiles')
      .insert({ id: created.user.id, display_name: name, username, role: body.role, active: true, business_id: me.business_id })
      .select('*')
      .single()
    if (pErr) {
      await admin.auth.admin.deleteUser(created.user.id)
      return json(400, { error: pErr.message })
    }
    return json(200, { profile })
  }

  if (body.action === 'update') {
    const { data: target } = await admin.from('profiles').select('*').eq('id', body.id).maybeSingle()
    // Only people in the caller's own business.
    if (!target || target.business_id !== me.business_id) return json(404, { error: 'Not found' })
    if (target.id === caller.user.id) return json(403, { error: 'You cannot change your own access' })
    const { data: founder } = await admin
      .from('profiles')
      .select('id')
      .eq('role', 'owner')
      .eq('business_id', me.business_id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (founder?.id === target.id) return json(403, { error: 'The founding owner cannot be changed' })

    const patch: Record<string, unknown> = {}
    if (body.display_name !== undefined) {
      const n = String(body.display_name).trim()
      if (!n) return json(400, { error: 'Name is required' })
      patch.display_name = n
    }
    if (body.role !== undefined) {
      if (!validRole(body.role)) return json(400, { error: 'Role must be owner, admin or staff' })
      patch.role = body.role
    }
    if (body.active !== undefined) patch.active = !!body.active

    if (body.pin !== undefined) {
      if (!validPin(body.pin)) return json(400, { error: 'PIN must be 6 digits' })
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.pin })
      if (error) return json(400, { error: error.message })
    }
    // Turning access off also blocks sign-in; turning it on lifts the block.
    if (body.active !== undefined) {
      await admin.auth.admin.updateUserById(body.id, { ban_duration: body.active ? 'none' : '876000h' })
    }

    if (Object.keys(patch).length) {
      const { data: profile, error } = await admin.from('profiles').update(patch).eq('id', body.id).select('*').single()
      if (error) return json(400, { error: error.message })
      return json(200, { profile })
    }
    return json(200, { profile: target })
  }

  return json(400, { error: 'Unknown action' })
}
