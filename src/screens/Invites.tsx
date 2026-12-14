import { Check, Copy, Link2, MessageCircle, Share2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, Card, Empty, Field, Input, List, Page, Row, Section, cx } from '@/components/ui'
import { useBooks } from '@/lib/data'
import * as f from '@/lib/format'
import { useT, type Key } from '@/lib/i18n'
import type { Role } from '@/lib/model'
import { useSession } from '@/lib/session'
import { supabase } from '@/lib/supabase'

interface Invite {
  id: string
  role: Role
  display_name: string | null
  created_at: string
  expires_at: string
  created_by: string
}

async function callInvites<T>(body: Record<string, unknown>, signedIn = true): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (signedIn) headers.authorization = `Bearer ${(await supabase!.auth.getSession()).data.session?.access_token ?? ''}`
  const res = await fetch('/.netlify/functions/invites', { method: 'POST', headers, body: JSON.stringify(body) })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
  return json
}

const linkFor = (token: string) => `${location.origin}/join/${token}`

/* ── Pending invites, shown on the Team screen ──────────────────────────── */
export function PendingInvites() {
  const { t, lang } = useT()
  const b = useBooks()
  const [items, setItems] = useState<Invite[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = () =>
    callInvites<{ invites: Invite[] }>({ action: 'list' })
      .then((r) => setItems(r.invites))
      .catch((e: Error) => setErr(e.message))
  useEffect(() => {
    void load()
  }, [])

  return (
    <Section
      title={t('invitesPending')}
      aside={
        <Link to="/team/invite" className="text-sm font-semibold text-brand">
          {t('inviteSomeone')}
        </Link>
      }
    >
      {err ? (
        <p className="px-1 text-sm text-loss">{err}</p>
      ) : items == null ? null : items.length ? (
        <List>
          {items.map((i) => (
            <Row
              key={i.id}
              left={
                <span className="flex size-10 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
                  <Link2 className="size-5" />
                </span>
              }
              title={i.display_name || t('anyone')}
              sub={`${t(i.role)} · ${t('invitedBy')} ${b.data.profiles.find((p) => p.id === i.created_by)?.display_name ?? '—'} · ${t('expires')} ${f.date(i.expires_at.slice(0, 10), lang)}`}
              right={
                <button
                  type="button"
                  aria-label={t('cancelInvite')}
                  className="flex size-10 items-center justify-center rounded-full text-steel active:bg-well"
                  onClick={async () => {
                    await callInvites({ action: 'revoke', id: i.id })
                    void load()
                  }}
                >
                  <X className="size-5" />
                </button>
              }
            />
          ))}
        </List>
      ) : (
        <Empty title={t('noInvites')} hint={t('noInvitesHint')} />
      )}
    </Section>
  )
}

/* ── Create an invite link (owners) ─────────────────────────────────────── */
export function InviteForm() {
  const { t } = useT()
  const [role, setRole] = useState<Role>('staff')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  if (link) {
    const message = `${t('inviteMessage')} ${t(role)}: ${link}`
    return (
      <Page title={t('inviteReady')} back="/team">
        <div className="mt-2 space-y-4">
          <Card className="p-4">
            <p className="text-sm text-steel">{t('inviteReadyHint')}</p>
            <p className="mt-3 break-all rounded-xl bg-well px-3 py-2.5 font-mono text-sm">{link}</p>
          </Card>
          <a
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1f7a4d] px-5 font-semibold text-white active:opacity-90"
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle className="size-5" /> {t('sendWhatsApp')}
          </a>
          <div className="flex gap-3">
            {typeof navigator.share === 'function' && (
              <Button variant="secondary" className="flex-1" onClick={() => void navigator.share({ title: 'Kanta', text: message }).catch(() => {})}>
                <Share2 className="size-4" /> {t('share')}
              </Button>
            )}
            <Button
              variant="secondary"
              className="flex-1"
              onClick={async () => {
                await navigator.clipboard.writeText(link)
                setCopied(true)
              }}
            >
              {copied ? <Check className="size-4 text-in" /> : <Copy className="size-4" />} {copied ? t('copied') : t('copyLink')}
            </Button>
          </div>
          <p className="px-1 text-sm text-steel">{t('inviteOnce')}</p>
          <Button variant="ghost" block onClick={() => (setLink(null), setName(''), setCopied(false))}>
            {t('inviteAnother')}
          </Button>
        </div>
      </Page>
    )
  }

  return (
    <Page title={t('inviteSomeone')} back="/team">
      <div className="mt-2 space-y-5">
        <p className="px-1 text-sm text-steel">{t('inviteIntro')}</p>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t('inviteAs')}</legend>
          <div className="space-y-2">
            {(['staff', 'admin', 'owner'] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => setRole(r)}
                className={cx(
                  'flex w-full items-start gap-3 rounded-xl border bg-card px-4 py-3 text-left',
                  role === r ? 'border-ink ring-1 ring-ink' : 'border-line',
                )}
              >
                <span
                  className={cx(
                    'mt-1 size-4 shrink-0 rounded-full border-2',
                    role === r ? 'border-ink bg-ink shadow-[inset_0_0_0_3px_var(--color-card)]' : 'border-line',
                  )}
                />
                <span>
                  <span className="block font-medium">{t(r)}</span>
                  <span className="block text-sm text-steel">{t(`${r}Hint` as Key)}</span>
                </span>
              </button>
            ))}
          </div>
          {role === 'owner' && <p className="mt-2 rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-deep">{t('makeOwnerWarn')}</p>}
        </fieldset>
        <Field label={`${t('name')} (${t('optional')})`} hint={t('inviteNameHint')}>
          {(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Button
          block
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setErr(null)
            try {
              const r = await callInvites<{ token: string }>({ action: 'create', role, display_name: name })
              setLink(linkFor(r.token))
            } catch (e) {
              setErr((e as Error).message)
            }
            setBusy(false)
          }}
        >
          <Link2 className="size-4" /> {t('createInviteLink')}
        </Button>
        {err && <p className="enter px-1 text-sm text-loss">{err}</p>}
      </div>
    </Page>
  )
}

/* ── Opening a link (signed out) ────────────────────────────────────────── */
export function Join({ frame: Frame }: { frame: (p: { children: React.ReactNode }) => React.ReactNode }) {
  const { t } = useT()
  const { token = '' } = useParams()
  const nav = useNavigate()
  const { signIn } = useSession()
  const [info, setInfo] = useState<{ role: Role; display_name: string | null; invited_by: string } | null>(null)
  const [bad, setBad] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [login, setLogin] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    callInvites<{ role: Role; display_name: string | null; invited_by: string }>({ action: 'peek', token }, false)
      .then((r) => {
        setInfo(r)
        setName(r.display_name ?? '')
      })
      .catch((e: Error) => setBad(e.message))
  }, [token])

  if (bad)
    return (
      <Frame>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">{t('inviteProblem')}</h1>
        <p className="mt-3 text-steel">{bad}</p>
        <Button variant="secondary" className="mt-8" onClick={() => nav('/', { replace: true })}>
          {t('signIn')}
        </Button>
      </Frame>
    )
  if (!info) return <Frame>{null}</Frame>

  const staff = info.role === 'staff'
  const okPw = staff ? /^\d{6}$/.test(pw) : pw.length >= 10
  const ready = name.trim() && login.trim() && okPw && pw === pw2 && !busy

  return (
    <Frame>
      <p className="text-sm font-medium text-brand">{t('youAreInvited')}</p>
      <h1 className="mt-1 font-display text-3xl font-extrabold leading-tight tracking-tight">
        {t('joinAs')} {t(info.role)}
      </h1>
      <p className="mt-2 text-steel">
        {info.invited_by} {t('invitedYou')} {t(`${info.role}Hint` as Key)}
      </p>
      <form
        className="mt-7 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!ready) return
          setBusy(true)
          setErr(null)
          try {
            const r = await callInvites<{ login: string }>({ action: 'accept', token, display_name: name, login, password: pw }, false)
            const signErr = await signIn(r.login, pw)
            if (signErr) throw new Error(signErr)
            nav('/', { replace: true })
          } catch (e2) {
            setErr((e2 as Error).message)
            setBusy(false)
          }
        }}
      >
        <Field label={t('yourName')}>{(fid) => <Input id={fid} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t(staff ? 'username' : 'email')} hint={staff ? t('usernameHint') : undefined}>
          {(fid) => (
            <Input
              id={fid}
              type={staff ? 'text' : 'email'}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={login}
              onChange={(e) => setLogin(staff ? e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') : e.target.value)}
            />
          )}
        </Field>
        <Field label={t(staff ? 'newPin' : 'newPassword')} hint={t(staff ? 'newPinHint' : 'newPasswordHint')}>
          {(fid) => (
            <Input
              id={fid}
              type="password"
              autoComplete="new-password"
              inputMode={staff ? 'numeric' : undefined}
              maxLength={staff ? 6 : undefined}
              value={pw}
              onChange={(e) => setPw(staff ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)}
            />
          )}
        </Field>
        <Field label={t(staff ? 'confirmPin' : 'confirmPassword')} error={pw2 && pw !== pw2 ? t('noMatch') : null}>
          {(fid) => (
            <Input
              id={fid}
              type="password"
              autoComplete="new-password"
              inputMode={staff ? 'numeric' : undefined}
              maxLength={staff ? 6 : undefined}
              value={pw2}
              onChange={(e) => setPw2(staff ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" block disabled={!ready}>
          {t('joinKanta')}
        </Button>
        {err && <p className="enter text-sm text-loss">{err}</p>}
      </form>
    </Frame>
  )
}

/** A signed-in phone opened an invite link. */
export function JoinWhileSignedIn() {
  const { t } = useT()
  const { me, signOut } = useSession()
  return (
    <Page title={t('youAreInvited')} back="/">
      <Card className="mt-2 p-5">
        <p>
          {t('alreadySignedInAs')} <span className="font-semibold">{me?.name}</span>.
        </p>
        <p className="mt-2 text-sm text-steel">{t('signOutToJoin')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => void signOut()}>
          {t('signOut')}
        </Button>
      </Card>
    </Page>
  )
}
