import { Check, Download, Monitor, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, Field, Input, Section, cx } from '@/components/ui'
import { useT, type Key } from '@/lib/i18n'
import { isInstalled, platform, promptInstall, useCanInstall, type Platform } from '@/lib/install'
import { supabase } from '@/lib/supabase'

/* ── Install the app ────────────────────────────────────────────────────── */
const STEPS: Record<Platform, { title: Key; steps: Key[] }> = {
  android: { title: 'installAndroid', steps: ['installAndroid1', 'installAndroid2', 'installAndroid3'] },
  ios: { title: 'installIos', steps: ['installIos1', 'installIos2', 'installIos3'] },
  desktop: { title: 'installDesktop', steps: ['installDesktop1', 'installDesktop2'] },
}

export function InstallGuide() {
  const { t } = useT()
  const canInstall = useCanInstall()
  const [installed, setInstalled] = useState(isInstalled)
  const here = platform()
  const [shown, setShown] = useState<Platform>(here)

  useEffect(() => {
    const mq = matchMedia('(display-mode: standalone)')
    const on = () => setInstalled(isInstalled())
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  return (
    <Section title={t('installTitle')}>
      <Card className="p-4">
        <p className="text-sm text-steel">{t('installIntro')}</p>

        {installed ? (
          <p className="mt-3 flex items-center gap-2 font-medium text-in">
            <Check className="size-5" /> {t('installedNow')}
          </p>
        ) : (
          <>
            {canInstall && (
              <Button block className="mt-4" onClick={() => void promptInstall()}>
                <Download className="size-4" /> {t('installNow')}
              </Button>
            )}

            <div className="mt-4 flex gap-1 rounded-xl bg-well p-1" role="tablist">
              {(['android', 'ios', 'desktop'] as Platform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={shown === p}
                  onClick={() => setShown(p)}
                  className={cx(
                    'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors',
                    shown === p ? 'bg-card text-ink shadow-sm' : 'text-steel',
                  )}
                >
                  {p === 'desktop' ? <Monitor className="size-4" /> : <Smartphone className="size-4" />}
                  {t(p === 'android' ? 'android' : p === 'ios' ? 'iphone' : 'computer')}
                </button>
              ))}
            </div>

            <ol key={shown} className="stagger mt-4 space-y-3">
              {STEPS[shown].steps.map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-deep num">
                    {i + 1}
                  </span>
                  <span className="text-sm leading-6">{t(k)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-steel">{t(STEPS[shown].title)}</p>
          </>
        )}
      </Card>
    </Section>
  )
}

/* ── Password / PIN ─────────────────────────────────────────────────────── */
export function PasswordSection() {
  const { t } = useT()
  const [login, setLogin] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    void supabase?.auth.getUser().then(({ data }) => setLogin(data.user?.email ?? null))
  }, [])
  if (!supabase || !login) return null

  // Staff sign in with a username and a 6-digit PIN; owners and admins with email and password.
  const staff = login.endsWith('@kanta.local')
  const shownLogin = staff ? login.replace('@kanta.local', '') : login
  const tooShort = staff ? !/^\d{6}$/.test(pw) : pw.length < 10
  const mismatch = pw2.length > 0 && pw !== pw2
  const ready = !tooShort && pw === pw2 && !busy

  return (
    <Section title={t(staff ? 'pinTitle' : 'passwordTitle')}>
      <Card className="space-y-4 p-4">
        <p className="text-sm text-steel">
          {t('signedInAs')} <span className="font-medium text-ink">{shownLogin}</span>
        </p>
        <Field label={t(staff ? 'newPin' : 'newPassword')} hint={t(staff ? 'newPinHint' : 'newPasswordHint')}>
          {(fid) => (
            <Input
              id={fid}
              type="password"
              autoComplete="new-password"
              inputMode={staff ? 'numeric' : undefined}
              maxLength={staff ? 6 : undefined}
              value={pw}
              onChange={(e) => {
                setPw(e.target.value)
                setMsg(null)
              }}
            />
          )}
        </Field>
        <Field label={t(staff ? 'confirmPin' : 'confirmPassword')} error={mismatch ? t('noMatch') : null}>
          {(fid) => (
            <Input
              id={fid}
              type="password"
              autoComplete="new-password"
              inputMode={staff ? 'numeric' : undefined}
              maxLength={staff ? 6 : undefined}
              value={pw2}
              onChange={(e) => {
                setPw2(e.target.value)
                setMsg(null)
              }}
            />
          )}
        </Field>
        <Button
          block
          disabled={!ready}
          onClick={async () => {
            setBusy(true)
            const { error } = await supabase!.auth.updateUser({ password: pw })
            setBusy(false)
            if (error) setMsg({ ok: false, text: error.message })
            else {
              setMsg({ ok: true, text: t(staff ? 'pinChanged' : 'passwordChanged') })
              setPw('')
              setPw2('')
            }
          }}
        >
          {t(staff ? 'changePin' : 'changePassword')}
        </Button>
        {msg && (
          <p role="status" className={cx('enter text-sm', msg.ok ? 'text-in' : 'text-loss')}>
            {msg.text}
          </p>
        )}
      </Card>
    </Section>
  )
}
