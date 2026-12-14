export type Lang = 'en' | 'hi'
const locale = (l: Lang) => (l === 'hi' ? 'hi-IN' : 'en-IN')

/** 12,450 kg */
export function kg(n: number | null | undefined, lang: Lang = 'en') {
  if (n == null || Number.isNaN(n)) return '—'
  return `${new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 1 }).format(n)} kg`
}

/** 12.45 t, for big totals. Under a ton it stays in kg. */
export function weight(n: number | null | undefined, lang: Lang = 'en') {
  if (n == null || Number.isNaN(n)) return '—'
  if (Math.abs(n) < 1000) return kg(n, lang)
  return `${new Intl.NumberFormat(locale(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 1000)} t`
}

/** Just the number of tons, for the large readouts. */
export function tons(n: number, lang: Lang = 'en') {
  return new Intl.NumberFormat(locale(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 1000)
}

/** ₹1,25,000 */
export function inr(n: number | null | undefined, lang: Lang = 'en') {
  if (n == null || Number.isNaN(n)) return '—'
  return new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Math.abs(n) < 100 && n % 1 ? 2 : 0,
  }).format(n)
}

/** ₹32.50/kg */
export function rate(n: number | null | undefined, lang: Lang = 'en') {
  if (n == null || Number.isNaN(n)) return '—'
  return `${new Intl.NumberFormat(locale(lang), { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n)}/kg`
}

export function date(iso: string, lang: Lang = 'en') {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short' }).format(new Date(y!, m! - 1, d!))
}

export function dateLong(iso: string, lang: Lang = 'en') {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat(locale(lang), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y!, m! - 1, d!))
}

/** Today's date on this phone, as YYYY-MM-DD. */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const monthKey = (iso: string) => iso.slice(0, 7)

/** Parse what someone typed into a number field ("1,250.5" → 1250.5). */
export function parseNum(s: string): number | null {
  const v = Number(String(s).replace(/,/g, '').trim())
  return s.trim() === '' || Number.isNaN(v) ? null : v
}

/** "just now", "5 min ago", "3 h ago", then the date. For the activity list. */
export function timeAgo(iso: string, lang: Lang = 'en') {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  const rtf = new Intl.RelativeTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'auto', style: 'short' })
  if (s < 60) return rtf.format(0, 'second')
  if (s < 3600) return rtf.format(-Math.floor(s / 60), 'minute')
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), 'hour')
  if (s < 7 * 86400) return rtf.format(-Math.floor(s / 86400), 'day')
  return new Date(iso).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' })
}

/** ₹1.2L, ₹3.4Cr — for chart axes. */
export function inrShort(n: number, lang: Lang = 'en') {
  return new Intl.NumberFormat(locale(lang), { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

/** "Dec" or "Dec 25" from YYYY-MM. */
export function monthShort(ym: string, lang: Lang = 'en', withYear = false) {
  const d = new Date(`${ym}-01T00:00:00Z`)
  return new Intl.DateTimeFormat(locale(lang), { month: 'short', ...(withYear ? { year: '2-digit' } : {}), timeZone: 'UTC' }).format(d)
}
