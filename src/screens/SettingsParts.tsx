import { BellOff, BellRing, Check, Download, Monitor, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, Field, Input, Section, Segmented, cx } from '@/components/ui'
import * as f from '@/lib/format'
import { useT, type Key } from '@/lib/i18n'
import { isInstalled, platform, promptInstall, useCanInstall, type Platform } from '@/lib/install'
import { currentSubscription, disablePush, enablePush, myDevices, pushSupported, type Device } from '@/lib/push'
import { supabase } from '@/lib/supabase'
import { setThemeChoice, useThemeChoice, type ThemeChoice } from '@/lib/theme'
import type { BusinessDetails } from '@/lib/model'
import { useSession } from '@/lib/session'
import { BusinessFields } from './Auth'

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
                  <span className="text-sm leading-6">{t(k).replace('{site}', location.host)}</span>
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

/* ── Notifications ──────────────────────────────────────────────────────── */
export function NotificationsSection() {
  const { t, lang } = useT()
  const supported = pushSupported()
  const [here, setHere] = useState<string | null>(null) // this device's endpoint when on
  const [devices, setDevices] = useState<Device[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const refresh = async () => {
    setHere((await currentSubscription())?.endpoint ?? null)
    setDevices(await myDevices())
  }
  useEffect(() => {
    void refresh()
  }, [])

  const on = here != null && typeof Notification !== 'undefined' && Notification.permission === 'granted'
  const iosNotInstalled = platform() === 'ios' && !isInstalled()

  return (
    <Section title={t('notifTitle')}>
      <Card className="p-4">
        <p className="text-sm text-steel">{t('notifIntro')}</p>

        {!supported || iosNotInstalled ? (
          <p className="mt-3 text-sm">{t(iosNotInstalled ? 'notifIosHint' : 'notifUnsupported')}</p>
        ) : (
          <>
            <p className={cx('mt-3 flex items-center gap-2 font-medium', on ? 'text-in' : 'text-ink')}>
              {on ? <BellRing className="size-5" /> : <BellOff className="size-5 text-steel" />}
              {t(on ? 'notifOnHere' : 'notifOffHere')}
            </p>
            <Button
              block
              variant={on ? 'secondary' : 'primary'}
              className="mt-3"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setMsg(null)
                if (on) await disablePush()
                else {
                  const err = await enablePush()
                  if (err) setMsg(err === 'denied' ? t('notifDenied') : err === 'unsupported' ? t('notifUnsupported') : err)
                }
                await refresh()
                setBusy(false)
              }}
            >
              {t(on ? 'notifTurnOff' : 'notifTurnOn')}
            </Button>
            {msg && <p className="enter mt-2 text-sm text-loss">{msg}</p>}
          </>
        )}
        <p className="mt-3 text-xs text-steel">{t('notifMoneyNote')}</p>
      </Card>

      {devices.length > 0 && (
        <>
          <p className="mb-2 mt-4 px-1 text-sm font-medium">{t('notifDevices')}</p>
          <Card className="divide-y divide-line">
            {devices.map((d) => (
              <div key={d.endpoint} className="flex items-center gap-3 px-4 py-3">
                {/Windows|Mac|computer/.test(d.device ?? '') ? <Monitor className="size-5 text-steel" /> : <Smartphone className="size-5 text-steel" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {d.device ?? '—'}
                    {d.endpoint === here && (
                      <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-deep">{t('thisDevice')}</span>
                    )}
                  </p>
                  <p className="text-sm text-steel">
                    {t('lastActive')} {f.timeAgo(d.last_seen_at, lang)}
                  </p>
                </div>
              </div>
            ))}
          </Card>
        </>
      )}
    </Section>
  )
}

/* ── Appearance ─────────────────────────────────────────────────────────── */
export function AppearanceSection() {
  const { t } = useT()
  const choice = useThemeChoice()
  return (
    <Section title={t('appearance')}>
      <Segmented<ThemeChoice>
        value={choice}
        onChange={setThemeChoice}
        options={[
          { value: 'system', label: t('themeSystem') },
          { value: 'light', label: t('themeLight') },
          { value: 'dark', label: t('themeDark') },
        ]}
      />
      <p className="mt-2 px-1 text-sm text-steel">{t('appearanceHint')}</p>
    </Section>
  )
}

/* ── Business details (owners edit; everyone else reads) ───────────────── */
export function BusinessSection() {
  const { t } = useT()
  const { business, saveBusiness, canManageTeam } = useSession()
  const [draft, setDraft] = useState<BusinessDetails | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const value: BusinessDetails = draft ?? {
    name: business?.name ?? '',
    kind: business?.kind ?? null,
    phone: business?.phone ?? null,
    address: business?.address ?? null,
    city: business?.city ?? null,
    state: business?.state ?? null,
    pincode: business?.pincode ?? null,
    gstin: business?.gstin ?? null,
  }
  return (
    <Section title={t('businessDetails')}>
      <Card className="p-4">
        {!canManageTeam && <p className="mb-4 text-sm text-steel">{t('businessReadOnly')}</p>}
        <BusinessFields value={value} onChange={(v) => (setDraft(v), setMsg(null))} readOnly={!canManageTeam} />
        {canManageTeam && (
          <Button
            className="mt-4"
            disabled={!draft || !value.name.trim()}
            onClick={async () => {
              const err = await saveBusiness(value)
              setMsg(err ? { ok: false, text: err } : { ok: true, text: t('saved') })
              if (!err) setDraft(null)
            }}
          >
            {t('save')}
          </Button>
        )}
        {msg && <p className={cx('enter mt-2 text-sm', msg.ok ? 'text-in' : 'text-loss')}>{msg.text}</p>}
      </Card>
    </Section>
  )
}

/* ── Your own name and phone ────────────────────────────────────────────── */
export function YourDetailsSection() {
  const { t } = useT()
  const { me, saveMyDetails } = useSession()
  const [name, setName] = useState(me?.name ?? '')
  const [phone, setPhone] = useState(me?.phone ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = name !== (me?.name ?? '') || phone !== (me?.phone ?? '')
  return (
    <Section title={t('yourDetails')}>
      <Card className="space-y-4 p-4">
        <Field label={t('yourName')}>
          {(fid) => <Input id={fid} autoComplete="name" value={name} onChange={(e) => (setName(e.target.value), setMsg(null))} />}
        </Field>
        <Field label={`${t('yourPhone')} (${t('optional')})`}>
          {(fid) => <Input id={fid} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => (setPhone(e.target.value), setMsg(null))} />}
        </Field>
        <Button
          disabled={!changed || !name.trim()}
          onClick={async () => {
            const err = await saveMyDetails(name, phone)
            setMsg(err ? { ok: false, text: err } : { ok: true, text: t('saved') })
          }}
        >
          {t('save')}
        </Button>
        {msg && <p className={cx('enter text-sm', msg.ok ? 'text-in' : 'text-loss')}>{msg.text}</p>}
      </Card>
    </Section>
  )
}
