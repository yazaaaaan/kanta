import { Logo } from '@/components/Logo'
import type { BusinessDetails, NewBusiness } from '@/lib/model'
import { Hourglass } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button, Field, Input } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { useSession } from '@/lib/session'

export function Frame({ children }: { children: ReactNode }) {
  const { lang, setLang } = useT()
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-5 pb-10 safe-top">
      <div className="flex items-center justify-between pt-5">
        <Logo />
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

const EMPTY_BUSINESS: NewBusiness = {
  name: '',
  kind: null,
  phone: null,
  address: null,
  city: null,
  state: null,
  pincode: null,
  gstin: null,
  owner_name: '',
  owner_phone: null,
}

/** Business and personal details: used on sign-up and (without the personal part) in Settings. */
export function BusinessFields({ value, onChange, readOnly }: { value: BusinessDetails; onChange: (v: BusinessDetails) => void; readOnly?: boolean }) {
  const { t } = useT()
  const set = (k: keyof BusinessDetails) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value })
  const v = (k: keyof BusinessDetails) => value[k] ?? ''
  return (
    <div className="space-y-4">
      <Field label={t('businessName')}>
        {(fid) => <Input id={fid} autoComplete="organization" value={v('name')} onChange={set('name')} readOnly={readOnly} />}
      </Field>
      <Field label={`${t('businessKind')} (${t('optional')})`} hint={t('businessKindHint')}>
        {(fid) => <Input id={fid} value={v('kind')} onChange={set('kind')} readOnly={readOnly} />}
      </Field>
      <Field label={`${t('businessPhone')} (${t('optional')})`}>
        {(fid) => <Input id={fid} type="tel" inputMode="tel" autoComplete="tel" value={v('phone')} onChange={set('phone')} readOnly={readOnly} />}
      </Field>
      <Field label={`${t('address')} (${t('optional')})`}>
        {(fid) => <Input id={fid} autoComplete="street-address" value={v('address')} onChange={set('address')} readOnly={readOnly} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('city')}>
          {(fid) => <Input id={fid} autoComplete="address-level2" value={v('city')} onChange={set('city')} readOnly={readOnly} />}
        </Field>
        <Field label={t('pincode')}>
          {(fid) => (
            <Input id={fid} inputMode="numeric" autoComplete="postal-code" maxLength={6} value={v('pincode')} onChange={set('pincode')} readOnly={readOnly} />
          )}
        </Field>
      </div>
      <Field label={t('state')}>
        {(fid) => <Input id={fid} autoComplete="address-level1" value={v('state')} onChange={set('state')} readOnly={readOnly} />}
      </Field>
      <Field label={`GSTIN (${t('optional')})`} hint={t('gstinHint')}>
        {(fid) => (
          <Input
            id={fid}
            autoCapitalize="characters"
            maxLength={15}
            value={v('gstin')}
            onChange={(e) => onChange({ ...value, gstin: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') })}
            readOnly={readOnly}
          />
        )}
      </Field>
    </div>
  )
}

export function SetupOwner() {
  const { t } = useT()
  const { createBusiness, signOut, request } = useSession()
  const [b, setB] = useState<NewBusiness>(request ? { ...EMPTY_BUSINESS, ...request } : EMPTY_BUSINESS)
  const [step, setStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const gstOk = !b.gstin || /^[0-9]{2}[A-Z0-9]{13}$/.test(b.gstin)
  return (
    <Frame>
      <p className="text-sm font-medium text-brand">
        {t('step')} {step} / 2
      </p>
      <h1 className="mt-1 font-display text-3xl font-extrabold leading-[1.05] tracking-tight">{step === 1 ? t('setupTitle') : t('aboutYou')}</h1>
      <p className="mt-2 text-steel">{step === 1 ? t('setupBody') : t('aboutYouBody')}</p>
      {request?.status === 'rejected' && step === 1 && <p className="mt-4 rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{t('requestRejected')}</p>}
      <form
        className="mt-7 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (step === 1) {
            if (b.name.trim() && gstOk) setStep(2)
            return
          }
          setBusy(true)
          setErr(null)
          try {
            await createBusiness(b)
          } catch (e2) {
            setErr((e2 as Error).message)
            setBusy(false)
          }
        }}
      >
        {step === 1 ? (
          <>
            <BusinessFields value={b} onChange={(v) => setB({ ...b, ...v })} />
            {!gstOk && <p className="text-sm text-loss">{t('gstinBad')}</p>}
            <Button type="submit" block disabled={!b.name.trim() || !gstOk}>
              {t('next')}
            </Button>
          </>
        ) : (
          <>
            <Field label={t('yourName')}>
              {(fid) => <Input id={fid} autoComplete="name" value={b.owner_name} onChange={(e) => setB({ ...b, owner_name: e.target.value })} />}
            </Field>
            <Field label={`${t('yourPhone')} (${t('optional')})`}>
              {(fid) => (
                <Input
                  id={fid}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={b.owner_phone ?? ''}
                  onChange={(e) => setB({ ...b, owner_phone: e.target.value })}
                />
              )}
            </Field>
            {err && <p className="rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{err}</p>}
            <Button type="submit" block disabled={busy || !b.owner_name.trim()}>
              {busy ? t('loading') : t('sendForApproval')}
            </Button>
            <Button variant="ghost" block onClick={() => setStep(1)}>
              {t('back')}
            </Button>
          </>
        )}
        <Button variant="ghost" block onClick={() => void signOut()}>
          {t('signOut')}
        </Button>
      </form>
    </Frame>
  )
}

export function AwaitingApproval() {
  const { t } = useT()
  const { request, recheck, signOut } = useSession()
  const [busy, setBusy] = useState(false)
  // Look again whenever the app comes back to the front.
  useEffect(() => {
    const onShow = () => document.visibilityState === 'visible' && void recheck()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [recheck])
  return (
    <Frame>
      <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
        <Hourglass className="size-6" />
      </span>
      <h1 className="mt-5 font-display text-3xl font-extrabold leading-[1.05] tracking-tight">{t('waitingTitle')}</h1>
      <p className="mt-2 text-steel">
        {t('waitingBody1')} <span className="font-semibold text-ink">{request?.name}</span> {t('waitingBody2')}
      </p>
      <div className="mt-8 space-y-3">
        <Button
          block
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await recheck()
            setBusy(false)
          }}
        >
          {busy ? t('loading') : t('checkAgain')}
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
