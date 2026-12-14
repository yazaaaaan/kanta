import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Null when no cloud is configured: the app runs in "this device only" mode. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null

export const cloudEnabled = supabase != null

/** Staff sign in with a username; Supabase needs an email, so we derive one. */
export const USERNAME_DOMAIN = 'kanta.local'
export const loginEmail = (id: string) => (id.includes('@') ? id.trim().toLowerCase() : `${id.trim().toLowerCase()}@${USERNAME_DOMAIN}`)
