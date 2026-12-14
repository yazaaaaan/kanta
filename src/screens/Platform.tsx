// For the Kanta owner only (APPROVER_EMAIL): approve new businesses and invite owners by email.
import { Check, Mail, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, Empty, Field, Input, List, Page, Row, Section, cx } from '@/components/ui'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cloudEnabled, supabase } from '@/lib/supabase'

interface Req {
  id: string
  email: string | null
  business_name: string
  kind: string | null
  city: string | null
  state: string | null
  owner_name: string
  owner_phone: string | null
  gstin: string | null
  created_at: string
}

export async function callPlatform<T>(body: Record<string, unknown>): Promise<T> {
  const token = (await supabase!.auth.getSession()).data.session?.access_token ?? ''
  const res = await fetch('/.netlify/functions/platform', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
  return json
}

/** Whether this login is the Kanta owner (shows the New businesses screen). */
export function useIsPlatform() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!cloudEnabled || !navigator.onLine) return
    callPlatform<{ platform: boolean }>({ action: 'whoami' })
      .then((r) => setOn(r.platform))
      .catch(() => setOn(false))
  }, [])
  return on
}

export function Platform() {
  const { t, lang } = useT()
  const [data, setData] = useState<{ requests: Req[]; invites: { email: string; invited_at: string }[]; mail: boolean } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = () =>
    callPlatform<NonNullable<typeof data>>({ action: 'list' })
      .then(setData)
      .catch((e: Error) => setErr(e.message))
  useEffect(() => {
    void load()
  }, [])

  async function act(action: 'approve' | 'reject', id: string) {
    setBusy(id)
    try {
      await callPlatform({ action, id })
      await load()
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(null)
  }

  return (
    <Page title={t('newBusinesses')} back="/more">
      {err && <p className="mt-2 rounded-xl bg-loss-soft px-4 py-3 text-sm text-loss">{err}</p>}
      {data && !data.mail && <p className="mt-2 rounded-xl bg-brass-soft px-4 py-3 text-sm">{t('mailNotSetUp')}</p>}

      <Section title={t('waitingForYou')}>
        {!data ? null : data.requests.length ? (
          <div className="space-y-3">
            {data.requests.map((r) => (
              <Card key={r.id} className="enter p-4">
                <p className="font-display text-lg font-bold leading-tight">{r.business_name}</p>
                <p className="mt-0.5 text-sm text-steel">{[r.kind, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-steel">{t('owner')}</dt>
                  <dd>{r.owner_name}</dd>
                  {r.email && (
                    <>
                      <dt className="text-steel">{t('email')}</dt>
                      <dd className="break-all">{r.email}</dd>
                    </>
                  )}
                  {r.owner_phone && (
                    <>
                      <dt className="text-steel">{t('yourPhone').replace(/^Your /, '')}</dt>
                      <dd>{r.owner_phone}</dd>
                    </>
                  )}
                  {r.gstin && (
                    <>
                      <dt className="text-steel">GSTIN</dt>
                      <dd>{r.gstin}</dd>
                    </>
                  )}
                  <dt className="text-steel">{t('asked')}</dt>
                  <dd>{f.timeAgo(r.created_at, lang)}</dd>
                </dl>
                <div className="mt-4 flex gap-3">
                  <Button variant="secondary" className="flex-1" disabled={busy === r.id} onClick={() => void act('reject', r.id)}>
                    <X className="size-4" /> {t('reject')}
                  </Button>
                  <Button className="flex-1" disabled={busy === r.id} onClick={() => void act('approve', r.id)}>
                    <Check className="size-4" /> {t('approve')}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Empty title={t('noRequests')} hint={t('noRequestsHint')} />
        )}
      </Section>

      <Section title={t('inviteOwner')}>
        <Card className="space-y-4 p-4">
          <p className="text-sm text-steel">{t('inviteOwnerHint')}</p>
          <Field label={t('email')}>
            {(fid) => (
              <Input
                id={fid}
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                value={email}
                onChange={(e) => (setEmail(e.target.value), setMsg(null))}
              />
            )}
          </Field>
          <Button
            disabled={busy === 'invite' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
            onClick={async () => {
              setBusy('invite')
              try {
                const r = await callPlatform<{ emailed: boolean }>({ action: 'invite', email })
                setMsg({ ok: true, text: r.emailed ? `${t('inviteSentTo')} ${email.trim()}` : t('invitedNoMail') })
                setEmail('')
                await load()
              } catch (e) {
                setMsg({ ok: false, text: (e as Error).message })
              }
              setBusy(null)
            }}
          >
            <Mail className="size-4" /> {t('sendInvite')}
          </Button>
          {msg && <p className={cx('enter text-sm', msg.ok ? 'text-in' : 'text-loss')}>{msg.text}</p>}
        </Card>
        {!!data?.invites.length && (
          <div className="mt-3">
            <List>
              {data.invites.map((i) => (
                <Row
                  key={i.email}
                  title={i.email}
                  sub={`${t('invitedWord')} ${f.timeAgo(i.invited_at, lang)} · ${t('notSignedUpYet')}`}
                  right={
                    <button
                      type="button"
                      aria-label={t('cancelInvite')}
                      className="flex size-10 items-center justify-center rounded-full text-steel active:bg-well"
                      onClick={async () => {
                        await callPlatform({ action: 'uninvite', email: i.email })
                        await load()
                      }}
                    >
                      <X className="size-5" />
                    </button>
                  }
                />
              ))}
            </List>
          </div>
        )}
      </Section>
    </Page>
  )
}
