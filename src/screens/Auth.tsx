import { useState, type ReactNode } from 'react'
import { Button, Field, Input } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { useSession } from '@/lib/session'

function Frame({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useT()
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-5 pb-10 safe-top">
      <div className="flex items-center justify-between pt-5">
        <span className="font-display text-lg font-extrabold tracking-tight">
          {t('appName')}
          <span className="text-brand">.</span>
        </span>
        <button type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>
          {lang === 'en' ? 'हिंदी' : 'English'}
        </button>
      </div>
      <div className="flex flex-1 flex-col justify-center">{children}</div>
    </div>
  )
}

export function SignIn() {
  const { t } = useT()
  const { signIn, signUpOwner } = useSession()
  const [mode, setMode] = useState<'in' | 'owner'>('in')
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function go() {
    setBusy(true)
    setMsg(null)
    const err = mode === 'in' ? await signIn(id, pw) : await signUpOwner(id, pw, name)
    setBusy(false)
    if (err === 'check-email') setMsg(t('checkEmail'))
    else if (err) setMsg(err)
  }

  return (
    <Frame>
      <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight">{mode === 'in' ? t('signIn') : t('createAccount')}</h1>
      {mode === 'in' && <p className="mt-2 text-steel">{t('signInHint')}</p>}
      <form
        className="mt-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void go()
        }}
      >
        {mode === 'owner' && (
          <Field label={t('yourName')}>{(fid) => <Input id={fid} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        )}
        <Field label={mode === 'in' ? t('emailOrUsername') : t('email')}>
          {(fid) => (
            <Input
              id={fid}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              inputMode={mode === 'owner' ? 'email' : 'text'}
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('password')}>
          {(fid) => (
            <Input
              id={fid}
              type="password"
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
          )}
        </Field>
        {msg && <p className="rounded-xl bg-well px-4 py-3 text-sm">{msg}</p>}
        <Button type="submit" block disabled={busy || !id.trim() || pw.length < 6 || (mode === 'owner' && !name.trim())}>
          {busy ? t('loading') : mode === 'in' ? t('signIn') : t('createAccount')}
        </Button>
      </form>
      <button
        type="button"
        className="mt-6 text-sm font-medium text-brand-deep underline underline-offset-4"
        onClick={() => {
          setMode(mode === 'in' ? 'owner' : 'in')
          setMsg(null)
        }}
      >
        {mode === 'in' ? t('createOwner') : t('signIn')}
      </button>
    </Frame>
  )
}

export function SetupOwner() {
  const { t } = useT()
  const { claimOwnership, signOut } = useSession()
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)
  return (
    <Frame>
      <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight">{t('setupTitle')}</h1>
      <p className="mt-2 text-steel">{t('setupBody')}</p>
      <div className="mt-8 space-y-4">
        <Field label={t('yourName')}>{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {err && <p className="rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{err}</p>}
        <Button block disabled={!name.trim()} onClick={() => claimOwnership(name.trim()).catch((e: Error) => setErr(e.message))}>
          {t('becomeOwner')}
        </Button>
        <Button variant="ghost" block onClick={() => void signOut()}>
          {t('signOut')}
        </Button>
      </div>
    </Frame>
  )
}

export function NoAccess() {
  const { t } = useT()
  const { signOut } = useSession()
  return (
    <Frame>
      <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight">{t('noAccessTitle')}</h1>
      <p className="mt-2 text-steel">{t('noAccessBody')}</p>
      <div className="mt-8">
        <Button variant="secondary" block onClick={() => void signOut()}>
          {t('signOut')}
        </Button>
      </div>
    </Frame>
  )
}

export function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <span className="font-display text-2xl font-extrabold tracking-tight">
        Kanta<span className="text-brand">.</span>
      </span>
    </div>
  )
}
