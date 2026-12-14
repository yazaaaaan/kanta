// Vercel entry: the same handler Netlify runs (standard Request -> Response).
import handler from '../netlify/functions/platform.js'

export const GET = handler
export const POST = handler
