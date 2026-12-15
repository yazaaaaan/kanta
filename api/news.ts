// Vercel entry: the same handler Netlify runs (standard Request -> Response).
import handler from '../netlify/functions/news.js'

export const GET = handler
