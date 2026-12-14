// Who is using the app, and what they may do.
//   owner: everything, including adding and removing people
//   admin: everything except managing the team
//   staff: materials and weights only, never rates or money

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { clearLocal, db, getMeta, setMeta } from './db'
import { MONEY_TABLES, type Business, type BusinessDetails, type NewBusiness, type Profile, type Role } from './model'
import { cloudEnabled, loginEmail, supabase } from './supabase'
import { startSync, syncNow } from './sync'

export interface Me {
  id: string
  name: string
  role: Role
  phone?: string | null
}

type Status = 'loading' | 'signedOut' | 'needsOwner' | 'awaitingApproval' | 'noAccess' | 'ready'

/** This login's request to set up a business, if any. */
export interface BusinessRequest extends NewBusiness {
  status: 'pending' | 'approved' | 'rejected'
}

interface SessionValue {
  status: Status
  me: Me | null
  /** Rates, money and profit are visible. */
  canSeeMoney: boolean
  /** Can add, change and remove team members. */
  canManageTeam: boolean
  /** Can edit materials and other people's entries. */
  isManager: boolean
  signIn: (id: string, password: string) => Promise<string | null>
  signUpOwner: (email: string, password: string, name: string) => Promise<string | null>
  /** Sign-up: ask to set up a business (approved by the platform owner, or at once if invited). */
  createBusiness: (b: NewBusiness) => Promise<void>
  request: BusinessRequest | null
  /** Look again whether the request was approved. */
  recheck: () => Promise<void>
  business: Business | null
  saveBusiness: (b: BusinessDetails) => Promise<string | null>
  saveMyDetails: (name: string, phone: string) => Promise<string | null>
  setLocalName: (name: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<SessionValue | null>(null)

export function useSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside SessionProvider')
  return v
}

async function loadProfile(userId: string): Promise<Profile | null> {
  if (supabase && navigator.onLine) {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (!error) {
      if (data) await db.t('profiles').put(data as Profile)
      return (data as Profile | null) ?? null
    }
  }
  // Offline: use the copy saved on this phone.
  return (await db.t('profiles').get(userId)) ?? null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [me, setMe] = useState<Me | null>(null)
  const [business, setBusiness] = useState<Business | null>(null)
  const [request, setRequest] = useState<BusinessRequest | null>(null)

  const loadBusiness = useCallback(async () => {
    const saved = await getMeta<Business>('business')
    if (saved) setBusiness(saved)
    if (!supabase || !navigator.onLine) return
    const { data } = await supabase.from('businesses').select('*').maybeSingle()
    if (data) {
      await setMeta('business', data)
      setBusiness(data as Business)
    }
  }, [])

  const adopt = useCallback(
    async (p: Profile | null, userId: string) => {
      if (!p || !p.active || p.deleted_at) {
        setMe(null)
        setStatus('noAccess')
        return
      }
      const prev = await getMeta<Me>('me')
      // Demoted to staff, or a different person on this phone: drop money data.
      if ((prev && prev.id !== userId) || p.role === 'staff') {
        for (const t of MONEY_TABLES) await db.t(t).clear()
        const since = (await getMeta<Record<string, string>>('pulledUntil')) ?? {}
        for (const t of MONEY_TABLES) delete since[t]
        await setMeta('pulledUntil', since)
      }
      const next: Me = { id: userId, name: p.display_name, role: p.role, phone: p.phone ?? null }
      await setMeta('me', next)
      setMe(next)
      setStatus('ready')
      startSync()
      void loadBusiness()
    },
    [loadBusiness],
  )

  const resolveUser = useCallback(
    async (userId: string) => {
      const p = await loadProfile(userId)
      if (p) return adopt(p, userId)
      // Signed in but not on the team yet: either the first owner, or not invited.
      if (!supabase) return
      const { data } = await supabase.rpc('app_role')
      if (data) return adopt(await loadProfile(userId), userId)
      // Not on any team: they can ask to set up a business of their own.
      const { data: r } = await supabase.from('business_requests').select('*').eq('user_id', userId).maybeSingle()
      const req: BusinessRequest | null = r
        ? {
            status: r.status,
            name: r.business_name,
            kind: r.kind,
            phone: r.business_phone,
            address: r.address,
            city: r.city,
            state: r.state,
            pincode: r.pincode,
            gstin: r.gstin,
            owner_name: r.owner_name,
            owner_phone: r.owner_phone,
          }
        : null
      setRequest(req)
      setStatus(req?.status === 'pending' ? 'awaitingApproval' : 'needsOwner')
    },
    [adopt],
  )

  useEffect(() => {
    if (!cloudEnabled) {
      // This device only: one person, full access, nothing leaves the phone.
      void (async () => {
        const saved = await getMeta<Me>('me')
        const local: Me = saved ?? { id: 'local', name: 'Owner', role: 'owner' }
        if (!saved) await setMeta('me', local)
        setMe(local)
        setBusiness((await getMeta<Business>('business')) ?? null)
        setStatus('ready')
        startSync()
      })()
      return
    }
    let cancelled = false
    void (async () => {
      const { data } = await supabase!.auth.getSession()
      if (cancelled) return
      const userId = data.session?.user.id
      if (!userId) {
        setStatus('signedOut')
        return
      }
      // Open instantly from the saved profile, then confirm with the server.
      const saved = await getMeta<Me>('me')
      if (saved?.id === userId) {
        setMe(saved)
        setBusiness((await getMeta<Business>('business')) ?? null)
        setStatus('ready')
        startSync()
      }
      await resolveUser(userId)
    })()
    const { data: sub } = supabase!.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setMe(null)
        setStatus('signedOut')
      } else if (event === 'SIGNED_IN' && session) {
        void resolveUser(session.user.id)
      }
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [resolveUser])

  const signIn = useCallback(async (id: string, password: string) => {
    if (!supabase) return null
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(id), password })
    return error ? error.message : null
  }, [])

  const signUpOwner = useCallback(async (email: string, password: string, name: string) => {
    if (!supabase) return null
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name } } })
    if (error) return error.message
    if (!data.session) return 'check-email'
    return null
  }, [])

  const createBusiness = useCallback(
    async (b: NewBusiness) => {
      if (!supabase) return
      const { data: s } = await supabase.auth.getSession()
      const { error } = await supabase.rpc('request_business', {
        p_business_name: b.name,
        p_kind: b.kind,
        p_business_phone: b.phone,
        p_address: b.address,
        p_city: b.city,
        p_state: b.state,
        p_pincode: b.pincode,
        p_gstin: b.gstin,
        p_owner_name: b.owner_name,
        p_owner_phone: b.owner_phone,
      })
      if (error) throw error
      // Email the approver (skipped when the email was invited and the business already exists).
      await fetch('/.netlify/functions/platform', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${s.session!.access_token}` },
        body: JSON.stringify({ action: 'submitted' }),
      }).catch(() => undefined)
      await resolveUser(s.session!.user.id)
    },
    [resolveUser],
  )

  const recheck = useCallback(async () => {
    if (!supabase) return
    const { data: s } = await supabase.auth.getSession()
    if (s.session) await resolveUser(s.session.user.id)
  }, [resolveUser])

  const saveBusiness = useCallback(
    async (d: BusinessDetails) => {
      const clean = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v])) as BusinessDetails
      if (!clean.name) return 'Business name is required'
      if (!supabase) {
        const next: Business = { id: 'local', email: null, ...clean, name: clean.name }
        await setMeta('business', next)
        setBusiness(next)
        return null
      }
      const id = business?.id ?? (await getMeta<Business>('business'))?.id
      const { data, error } = await supabase.from('businesses').update(clean).eq('id', id!).select('*').maybeSingle()
      if (error || !data) return error?.message ?? 'Could not save'
      await setMeta('business', data)
      setBusiness(data as Business)
      return null
    },
    [business],
  )

  const saveMyDetails = useCallback(
    async (name: string, phone: string) => {
      if (!name.trim()) return 'Name is required'
      if (supabase) {
        const { error } = await supabase.rpc('update_my_details', { p_name: name, p_phone: phone })
        if (error) return error.message
      }
      const next = { ...(me as Me), name: name.trim(), phone: phone.trim() || null }
      await setMeta('me', next)
      setMe(next)
      return null
    },
    [me],
  )

  const setLocalName = useCallback(async (name: string) => {
    const next: Me = { id: 'local', name: name.trim() || 'Owner', role: 'owner' }
    await setMeta('me', next)
    setMe(next)
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await syncNow().catch(() => undefined)
    await supabase.auth.signOut()
    await clearLocal()
    setMe(null)
    setBusiness(null)
    setStatus('signedOut')
  }, [])

  const value = useMemo<SessionValue>(() => {
    const role = me?.role
    return {
      status,
      me,
      canSeeMoney: role === 'owner' || role === 'admin',
      canManageTeam: role === 'owner',
      isManager: role === 'owner' || role === 'admin',
      signIn,
      signUpOwner,
      createBusiness,
      request,
      recheck,
      business,
      saveBusiness,
      saveMyDetails,
      setLocalName,
      signOut,
    }
  }, [status, me, signIn, signUpOwner, createBusiness, request, recheck, business, saveBusiness, saveMyDetails, setLocalName, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
