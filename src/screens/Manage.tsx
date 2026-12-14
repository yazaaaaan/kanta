import { Bell, Boxes, Building2, ChevronRight, Contact, Download, RefreshCw, Settings as Cog, Tag, TrendingUp, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, ButtonLink, Card, Chip, Empty, Field, Input, List, NumInput, Page, Row, Section, Segmented, StickyActions, cx } from '@/components/ui'
import { rateOn } from '@/lib/calc'
import { materialName, useBooks } from '@/lib/data'
import { db, newRow, save } from '@/lib/db'
import * as f from '@/lib/format'
import { useT, type Key } from '@/lib/i18n'
import { ALL_TABLES, type Material, type Profile, type Rate, type Role } from '@/lib/model'
import { useSession } from '@/lib/session'
import { cloudEnabled, supabase } from '@/lib/supabase'
import { resetPull, syncNow, useSyncStatus } from '@/lib/sync'
import { addCommonMaterials } from './Stock'
import { AppearanceSection, BusinessSection, InstallGuide, NotificationsSection, PasswordSection, YourDetailsSection } from './SettingsParts'
import { PendingInvites } from './Invites'
import { useIsPlatform } from './Platform'

const live = <T extends { deleted_at: string | null }>(xs: T[]) => xs.filter((x) => !x.deleted_at)

/* ── More menu ──────────────────────────────────────────────────────────── */
export function More() {
  const { t } = useT()
  const { me, canSeeMoney, isManager, canManageTeam } = useSession()
  const isPlatform = useIsPlatform()
  const items: { to: string; icon: typeof Tag; label: Key; show: boolean }[] = [
    { to: '/platform', icon: Building2, label: 'newBusinesses', show: isPlatform },
    { to: '/growth', icon: TrendingUp, label: 'growth', show: true },
    { to: '/activity', icon: Bell, label: 'activity', show: true },
    { to: '/parties', icon: Contact, label: 'parties', show: true },
    { to: '/rates', icon: Tag, label: 'rates', show: canSeeMoney },
    { to: '/materials', icon: Boxes, label: 'materials', show: isManager },
    { to: '/team', icon: Users, label: 'team', show: canManageTeam },
    { to: '/settings', icon: Cog, label: 'settings', show: true },
  ]
  return (
    <Page title={t('more')}>
      <Card className="mt-2 flex items-center gap-3 p-4">
        <span className="flex size-11 items-center justify-center rounded-full bg-ink font-display font-bold text-paper">
          {me?.name.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <p className="font-semibold">{me?.name}</p>
          <p className="text-sm text-steel">{me && t(me.role)}</p>
        </div>
      </Card>
      <div className="mt-4">
        <List>
          {items
            .filter((i) => i.show)
            .map(({ to, icon: Icon, label }) => (
              <Row key={to} to={to} left={<Icon className="size-5 text-steel" />} title={t(label)} right={<ChevronRight className="size-4 text-steel" />} />
            ))}
        </List>
      </div>
    </Page>
  )
}

/* ── Rates ──────────────────────────────────────────────────────────────── */
export function Rates() {
  const { t, lang } = useT()
  const b = useBooks()
  const day = f.today()
  return (
    <Page title={t('rates')} back="/more">
      <p className="px-1 pt-1 text-sm text-steel">{t('ratesHint')}</p>
      {b.materials.length === 0 ? (
        <div className="mt-4">
          <Empty title={t('noMaterials')} action={<Button onClick={addCommonMaterials}>{t('addCommonMaterials')}</Button>} />
        </div>
      ) : (
        <div className="mt-3">
          <List>
            {b.materials
              .filter((m) => m.active)
              .map((m) => {
                const buy = rateOn(b.data.rates, m.id, day, 'buy_rate')
                const sell = rateOn(b.data.rates, m.id, day, 'sell_rate')
                const last = live(b.data.rates)
                  .filter((r) => r.material_id === m.id)
                  .sort((a, c) => c.date.localeCompare(a.date))[0]
                return (
                  <Link key={m.id} to={`/rates/${m.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-well">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{materialName(m, lang)}</p>
                      <p className="text-xs text-steel">{last ? `${t('lastUpdated')} ${f.date(last.date, lang)}` : t('noRate')}</p>
                    </div>
                    <div className="grid w-40 grid-cols-2 gap-2 text-right">
                      <div>
                        <p className="text-[11px] text-steel">{t('buyRate')}</p>
                        <p className="font-semibold num">{buy != null ? `₹${buy}` : '—'}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-steel">{t('sellRate')}</p>
                        <p className="font-semibold num">{sell != null ? `₹${sell}` : '—'}</p>
                      </div>
                    </div>
                  </Link>
                )
              })}
          </List>
        </div>
      )}
    </Page>
  )
}

export function RateForm() {
  const { id } = useParams()
  const { t, lang } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const m = b.materialById.get(id ?? '')
  const day = f.today()
  const todays = live(b.data.rates).find((r) => r.material_id === id && r.date === day)
  const [buy, setBuy] = useState('')
  const [sell, setSell] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (ready || !m) return
    const pb = rateOn(b.data.rates, m.id, day, 'buy_rate')
    const ps = rateOn(b.data.rates, m.id, day, 'sell_rate')
    setBuy(pb != null ? String(pb) : '')
    setSell(ps != null ? String(ps) : '')
    setReady(true)
  }, [ready, m, b.data.rates, day])
  if (!m)
    return (
      <Page title={t('rates')} back>
        {null}
      </Page>
    )
  const history = live(b.data.rates)
    .filter((r) => r.material_id === m.id)
    .sort((a, c) => c.date.localeCompare(a.date))
    .slice(0, 12)

  return (
    <Page title={materialName(m, lang)} back="/rates">
      <p className="px-1 pt-1 text-sm text-steel">{f.dateLong(day, lang)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label={t('buyRate')}>{(fid) => <NumInput id={fid} unit={t('perKg')} value={buy} onChange={(e) => setBuy(e.target.value)} />}</Field>
        <Field label={t('sellRate')}>{(fid) => <NumInput id={fid} unit={t('perKg')} value={sell} onChange={(e) => setSell(e.target.value)} />}</Field>
      </div>
      {history.length > 0 && (
        <Section title={t('history')}>
          <List>
            {history.map((r) => (
              <Row
                key={r.id}
                title={f.date(r.date, lang)}
                right={
                  <span className="text-sm">
                    {r.buy_rate != null ? `₹${r.buy_rate}` : '—'} · {r.sell_rate != null ? `₹${r.sell_rate}` : '—'}
                  </span>
                }
              />
            ))}
          </List>
        </Section>
      )}
      <StickyActions>
        <Button
          block
          disabled={f.parseNum(buy) == null && f.parseNum(sell) == null}
          onClick={async () => {
            await save('rates', {
              ...(todays ?? newRow<Rate>({ material_id: m.id, date: day, buy_rate: null, sell_rate: null })),
              buy_rate: f.parseNum(buy),
              sell_rate: f.parseNum(sell),
            })
            nav('/rates', { replace: true })
          }}
        >
          {t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

/* ── Materials ──────────────────────────────────────────────────────────── */
export function Materials() {
  const { t, lang } = useT()
  const b = useBooks()
  return (
    <Page title={t('materials')} back="/more" action={<ButtonLink to="/materials/new">{t('add')}</ButtonLink>}>
      {b.materials.length === 0 ? (
        <div className="mt-4">
          <Empty title={t('noMaterials')} action={<Button onClick={addCommonMaterials}>{t('addCommonMaterials')}</Button>} />
        </div>
      ) : (
        <div className="mt-2">
          <List>
            {b.materials.map((m) => (
              <Row
                key={m.id}
                to={`/materials/${m.id}`}
                title={materialName(m, lang)}
                sub={lang === 'hi' ? m.name : (m.name_hi ?? undefined)}
                right={
                  !m.active ? (
                    <Chip>{t('notInUse')}</Chip>
                  ) : Number(m.low_stock_kg) > 0 ? (
                    <span className="text-sm text-steel">⚑ {f.weight(Number(m.low_stock_kg), lang)}</span>
                  ) : undefined
                }
              />
            ))}
          </List>
        </div>
      )}
    </Page>
  )
}

export function MaterialForm() {
  const { id } = useParams()
  const { t } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const existing = id ? b.materialById.get(id) : undefined
  const [ready, setReady] = useState(!id)
  const [name, setName] = useState('')
  const [nameHi, setNameHi] = useState('')
  const [low, setLow] = useState('')
  const [active, setActive] = useState(true)
  useEffect(() => {
    if (ready || !existing) return
    setName(existing.name)
    setNameHi(existing.name_hi ?? '')
    setLow(Number(existing.low_stock_kg) ? String(existing.low_stock_kg) : '')
    setActive(existing.active)
    setReady(true)
  }, [ready, existing])
  return (
    <Page title={existing ? t('edit') : t('newMaterial')} back="/materials">
      <div className="space-y-5 pt-2">
        <Field label={t('name')}>{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={`${t('hindiName')} (${t('optional')})`}>
          {(fid) => <Input id={fid} lang="hi" value={nameHi} onChange={(e) => setNameHi(e.target.value)} />}
        </Field>
        <Field label={`${t('lowStockAt')} (${t('optional')})`}>
          {(fid) => <NumInput id={fid} unit={t('kgUnit')} value={low} onChange={(e) => setLow(e.target.value)} />}
        </Field>
        {existing && (
          <Segmented<'on' | 'off'>
            value={active ? 'on' : 'off'}
            onChange={(v) => setActive(v === 'on')}
            options={[
              { value: 'on', label: t('active') },
              { value: 'off', label: t('notInUse') },
            ]}
          />
        )}
      </div>
      <StickyActions>
        <Button
          block
          disabled={!name.trim()}
          onClick={async () => {
            await save('materials', {
              ...(existing ?? newRow<Material>({ name: '', name_hi: null, low_stock_kg: 0, sort_order: b.materials.length, active: true })),
              name: name.trim(),
              name_hi: nameHi.trim() || null,
              low_stock_kg: f.parseNum(low) ?? 0,
              active,
            })
            nav('/materials', { replace: true })
          }}
        >
          {t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

/* ── Team (owner only) ──────────────────────────────────────────────────── */
const ROLES: Role[] = ['owner', 'admin', 'staff']

/** The founding owner: the first owner, who set up the godown. Never editable by others. */
function founderId(profiles: Profile[]) {
  return live(profiles)
    .filter((p) => p.role === 'owner')
    .sort((a, c) => a.created_at.localeCompare(c.created_at) || a.id.localeCompare(c.id))[0]?.id
}

async function callMembers(body: Record<string, unknown>) {
  const { data } = await supabase!.auth.getSession()
  const res = await fetch('/.netlify/functions/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as { error?: string; profile?: Profile }
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
  if (json.profile) await db.t('profiles').put(json.profile)
  return json
}

export function Team() {
  const { t } = useT()
  const { me } = useSession()
  const b = useBooks()
  if (!cloudEnabled)
    return (
      <Page title={t('team')} back="/more">
        <Card className="mt-2 p-5 text-sm text-steel">{t('teamNeedsCloud')}</Card>
      </Page>
    )
  const founder = founderId(b.data.profiles)
  const people = live(b.data.profiles).sort(
    (a, c) => ROLES.indexOf(a.role) - ROLES.indexOf(c.role) || (a.id === founder ? -1 : c.id === founder ? 1 : a.display_name.localeCompare(c.display_name)),
  )
  return (
    <Page title={t('team')} back="/more" action={<ButtonLink to="/team/invite">{t('inviteSomeone')}</ButtonLink>}>
      <div className="mt-2">
        <List>
          {people.map((p) => (
            <Row
              key={p.id}
              to={p.id === me?.id || p.id === founder ? undefined : `/team/${p.id}`}
              left={
                <span className="flex size-10 items-center justify-center rounded-full bg-well font-semibold">{p.display_name.slice(0, 1).toUpperCase()}</span>
              }
              title={p.display_name}
              sub={[p.id === founder ? t('founder') : null, p.id === me?.id ? t('you') : null, p.username].filter(Boolean).join(' · ') || undefined}
              right={p.active ? <Chip tone={p.role === 'staff' ? 'neutral' : 'brand'}>{t(p.role)}</Chip> : <Chip tone="loss">{t('inactive')}</Chip>}
            />
          ))}
        </List>
      </div>
      <PendingInvites />
      <p className="mt-3 px-1 text-sm text-steel">
        {t('orAddDirectly')}{' '}
        <Link to="/team/new" className="font-semibold text-brand">
          {t('addMember')}
        </Link>
      </p>
      <Section title={t('role')}>
        <Card className="divide-y divide-line text-sm">
          {ROLES.map((r) => (
            <div key={r} className="px-4 py-3">
              <p className="font-medium">{t(r)}</p>
              <p className="text-steel">{t(`${r}Hint` as Key)}</p>
            </div>
          ))}
        </Card>
      </Section>
    </Page>
  )
}

export function MemberForm() {
  const { id } = useParams()
  const { t } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const existing = id ? b.data.profiles.find((p) => p.id === id) : undefined
  const [name, setName] = useState(existing?.display_name ?? '')
  const [username, setUsername] = useState(existing?.username ?? '')
  const [role, setRole] = useState<Role>(existing?.role ?? 'staff')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(body: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    try {
      await callMembers(body)
      await syncNow()
      nav('/team', { replace: true })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title={existing ? existing.display_name : t('addMember')} back="/team">
      <div className="space-y-5 pt-2">
        <Field label={t('name')}>{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {!existing && (
          <Field label={t('username')}>
            {(fid) => (
              <Input
                id={fid}
                autoCapitalize="none"
                autoCorrect="off"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
              />
            )}
          </Field>
        )}
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t('role')}</legend>
          <div className="space-y-2">
            {(['staff', 'admin', 'owner'] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => setRole(r)}
                className={cx(
                  'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left',
                  role === r ? 'border-ink bg-card ring-1 ring-ink' : 'border-line bg-card',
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
          {role === 'owner' && existing?.role !== 'owner' && (
            <p className="mt-2 rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-deep">{t('makeOwnerWarn')}</p>
          )}
        </fieldset>
        <Field label={existing ? `${t('resetPin')} (${t('optional')})` : t('pin')} hint={t('pinHint')}>
          {(fid) => <NumInput id={fid} inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />}
        </Field>
        {existing && (
          <Button
            variant={existing.active ? 'danger' : 'secondary'}
            block
            disabled={busy}
            onClick={() => run({ action: 'update', id: existing.id, active: !existing.active })}
          >
            {existing.active ? t('deactivate') : t('reactivate')}
          </Button>
        )}
        {error && <p className="rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{error}</p>}
      </div>
      <StickyActions>
        <Button
          block
          disabled={busy || !name.trim() || (!existing && (!username || pin.length !== 6)) || (!!existing && pin.length > 0 && pin.length !== 6)}
          onClick={() =>
            run(
              existing
                ? { action: 'update', id: existing.id, display_name: name.trim(), role, ...(pin ? { pin } : {}) }
                : { action: 'create', display_name: name.trim(), username, role, pin },
            )
          }
        >
          {busy ? t('saving') : t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

/* ── Settings ───────────────────────────────────────────────────────────── */
export function Settings() {
  const { t, lang, setLang } = useT()
  const { me, signOut, setLocalName } = useSession()
  const s = useSyncStatus()
  const [name, setName] = useState(me?.name ?? '')

  async function backup() {
    const out: Record<string, unknown> = { app: 'kanta', exportedAt: new Date().toISOString() }
    for (const tb of ALL_TABLES) out[tb] = await db.t(tb).toArray()
    const blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `kanta-backup-${f.today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Page title={t('settings')} back="/more">
      <Section title={t('language')}>
        <Segmented<'en' | 'hi'>
          value={lang}
          onChange={setLang}
          options={[
            { value: 'en', label: 'English' },
            { value: 'hi', label: 'हिंदी' },
          ]}
        />
      </Section>

      <AppearanceSection />

      {cloudEnabled && <YourDetailsSection />}
      <BusinessSection />

      {!cloudEnabled && (
        <Section title={t('yourName')}>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Button variant="secondary" onClick={() => setLocalName(name)}>
              {t('save')}
            </Button>
          </div>
          <Card className="mt-3 p-4">
            <p className="font-medium">{t('localModeTitle')}</p>
            <p className="mt-1 text-sm text-steel">{t('localModeBody')}</p>
          </Card>
        </Section>
      )}

      {cloudEnabled && (
        <Section title={t('sync')}>
          <Card className="divide-y divide-line">
            <div className="flex items-center justify-between px-4 py-3">
              <span className={cx('font-medium', s.state === 'error' && 'text-loss')}>
                {{ local: t('localOnly'), offline: t('offline'), syncing: t('syncing'), synced: t('synced'), error: t('syncError') }[s.state]}
              </span>
              <Button variant="secondary" onClick={() => void syncNow()}>
                <RefreshCw className={cx('size-4', s.state === 'syncing' && 'animate-spin')} /> {t('syncNow')}
              </Button>
            </div>
            {s.lastSyncAt && <p className="px-4 py-2.5 text-sm text-steel">{new Date(s.lastSyncAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}</p>}
            {s.pending > 0 && (
              <p className="px-4 py-2.5 text-sm">
                <span className="num font-semibold">{s.pending}</span> {t('pending')}
              </p>
            )}
            {s.failed > 0 && (
              <p className="px-4 py-2.5 text-sm text-loss">
                <span className="num font-semibold">{s.failed}</span> {t('rejected')}
              </p>
            )}
            {s.message && <p className="px-4 py-2.5 text-xs text-loss">{s.message}</p>}
          </Card>
        </Section>
      )}

      {cloudEnabled && <NotificationsSection />}

      <InstallGuide />

      {cloudEnabled && <PasswordSection />}

      <Section title={t('backup')}>
        <Button variant="secondary" block onClick={backup}>
          <Download className="size-4" /> {t('backup')}
        </Button>
        <p className="mt-2 px-1 text-sm text-steel">{t('backupHint')}</p>
      </Section>

      {cloudEnabled && (
        <div className="mt-8">
          <Button variant="danger" block onClick={() => void signOut()}>
            {t('signOut')}
          </Button>
        </div>
      )}
      <p className="mt-8 text-center text-xs text-steel">
        {t('appName')} · {me?.name} · {me && t(me.role)}
      </p>
      <FullResync />
    </Page>
  )
}

/** Re-download everything, if a phone ever looks out of date. */
function FullResync(): ReactNode {
  const { t } = useT()
  if (!cloudEnabled) return null
  return (
    <button
      type="button"
      className="mx-auto mt-2 block text-xs text-steel underline"
      onClick={async () => {
        await resetPull()
        await syncNow()
      }}
    >
      {t('fullResync')}
    </button>
  )
}
