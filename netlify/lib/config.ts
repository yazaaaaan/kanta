// Public settings the server functions need. Variables set in netlify.toml only exist during the build,
// so the functions fall back to these. Both values are public by design (they also ship inside the app).
// Secrets (SUPABASE_SERVICE_ROLE_KEY, VAPID_PRIVATE_KEY) come only from Netlify's environment variables.
export const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? 'https://boqhequfrbgpggzqzggz.supabase.co'
export const VAPID_PUBLIC_KEY = process.env.VITE_VAPID_PUBLIC_KEY ?? 'BC7y-N1erSCI_yYVxgC_-SxW9kyQiIdjz3QghoARfG-RToqd5DU4WPOx5zgSAHpSEEjZljAo0E8TXW3ee-l1agw'
/** Where the app lives: SITE_URL if set, else the Vercel production domain, else the Netlify one. */
export const SITE_URL =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://kanta-godown.netlify.app')
