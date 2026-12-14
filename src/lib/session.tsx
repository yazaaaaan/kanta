// Who is using the app, and what they may do.
//   owner: everything, including adding and removing people
//   admin: everything except managing the team
//   staff: materials and weights only, never rates or money

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { clearLocal, db, getMeta, setMeta } from './db'
import { MONEY_TABLES, type Profile, type Role } from './model'
import { cloudEnabled, loginEmail, supabase } from './supabase'
import { startSync, syncNow } from './sync'

export interface Me {
  id: string
  name: string
  role: Role
}

type Status = 'loading' | 'signedOut' | 'needsOwner' | 'noAccess' | 'ready'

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
  claimOwnership: (name: string) => Promise<void>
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

  const adopt = useCallback(async (p: Profile | null, userId: string) => {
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
    const next: Me = { id: userId, name: p.display_name, role: p.role }
    await setMeta('me', next)
    setMe(next)
    setStatus('ready')
    startSync()
  }, [])

  const resolveUser = useCallback(
    async (userId: string) => {
      const p = await loadProfile(userId)
      if (p) return adopt(p, userId)
      // Signed in but not on the team yet: either the first owner, or not invited.
      if (!supabase) return
      const { data } = await supabase.rpc('app_role')
      if (data) return adopt(await loadProfile(userId), userId)
      const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true })
      setStatus(count === 0 || count == null ? 'needsOwner' : 'noAccess')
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

  const claimOwnership = useCallback(
    async (name: string) => {
      if (!supabase) return
      const { data: s } = await supabase.auth.getSession()
      const { data, error } = await supabase.rpc('claim_ownership', { p_name: name })
      if (error) throw error
      if (data === 'owner' || data === 'admin' || data === 'staff') await resolveUser(s.session!.user.id)
      else setStatus('noAccess')
    },
    [resolveUser],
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
      claimOwnership,
      setLocalName,
      signOut,
    }
  }, [status, me, signIn, signUpOwner, claimOwnership, setLocalName, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
