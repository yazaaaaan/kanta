// Email through the platform owner's Gmail (SMTP with an app password).
// Needs GMAIL_USER and GMAIL_APP_PASSWORD in Netlify; without them nothing is sent and callers say so.
import { createTransport } from 'nodemailer'

export const mailReady = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD)

const clean = (s: string) => s.replace(/["'<>\s]/g, '').toLowerCase()

/** Who approves new businesses (APPROVER_EMAIL, one or more, comma-separated). Defaults to the Gmail account that sends the mail. */
export const approverEmails = () =>
  (process.env.APPROVER_EMAIL || process.env.GMAIL_USER || '')
    .split(/[,;]/)
    .map(clean)
    .filter((e) => e.includes('@'))
export const approverEmail = () => approverEmails()[0] ?? ''

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export async function sendMail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  if (!mailReady()) return false
  const t = createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, '') },
  })
  try {
    await t.sendMail({ from: `Kanta <${process.env.GMAIL_USER}>`, to, subject, html, text })
    return true
  } catch (e) {
    console.error('mail failed', (e as Error).message)
    return false
  }
}

/** A plain branded email body. */
export function mailHtml(title: string, body: string, button?: { href: string; label: string }) {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#121a25">
  <p style="font-weight:800;font-size:18px;margin:0 0 16px">Kanta</p>
  <h1 style="font-size:20px;margin:0 0 12px">${title}</h1>
  <div style="font-size:15px;line-height:1.5;color:#3a4656">${body}</div>
  ${button ? `<p style="margin:24px 0"><a href="${button.href}" style="background:#016390;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>` : ''}
</div>`
}
