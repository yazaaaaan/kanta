import { ArrowDownToLine, ArrowUpFromLine, IndianRupee, Pencil, Phone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Button, ButtonLink, Card, Dot, Empty, Field, Input, List, NumInput, Page, Row, Section, Segmented, Select, StickyActions } from '@/components/ui'
import { loadVendorValue, netKg } from '@/lib/calc'
import { useBooks } from '@/lib/data'
import { newRow, remove, save } from '@/lib/db'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { Party, PartyKind, PartyOpening, Payment, PaymentDirection, PaymentMode } from '@/lib/model'
import { useSession } from '@/lib/session'

const live = <T extends { deleted_at: string | null }>(xs: T[]) => xs.filter((x) => !x.deleted_at)

export function Parties() {
  const { t, lang } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const [tab, setTab] = useState<'vendor' | 'buyer'>('vendor')
  const [q, setQ] = useState('')
  const list = b.parties.filter((p) => (p.kind === tab || p.kind === 'both') && p.name.toLowerCase().includes(q.trim().toLowerCase()))
  const totals = list.reduce(
    (a, p) => {
      const bal = b.balances.get(p.id)?.balance ?? 0
      if (bal > 0) a.owed += bal
      else a.owe -= bal
      return a
    },
    { owed: 0, owe: 0 },
  )

  return (
    <Page title={t('parties')} back="/more" action={<ButtonLink to={`/parties/new?kind=${tab}`}>{t('add')}</ButtonLink>}>
      <div className="pt-2">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'vendor', label: t('vendors') },
            { value: 'buyer', label: t('buyers') },
          ]}
        />
      </div>
      {canSeeMoney && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Card className="p-3.5">
            <p className="text-xs text-steel">{t('theyOwe')}</p>
            <p className="mt-0.5 font-semibold text-in num">{f.inr(totals.owed, lang)}</p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-steel">{t('youOwe')}</p>
            <p className="mt-0.5 font-semibold text-loss num">{f.inr(totals.owe, lang)}</p>
          </Card>
        </div>
      )}
      <div className="mt-3">
        <Input type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mt-3">
        {list.length ? (
          <List>
            {list.map((p) => {
              const bal = b.balances.get(p.id)?.balance ?? 0
              return (
                <Row
                  key={p.id}
                  to={`/parties/${p.id}`}
                  title={p.name}
                  sub={[p.place, p.phone].filter(Boolean).join(' · ') || undefined}
                  right={
                    canSeeMoney ? (
                      <span className={bal > 0 ? 'text-in' : bal < 0 ? 'text-loss' : 'text-steel'}>{bal === 0 ? '—' : f.inr(Math.abs(bal), lang)}</span>
                    ) : undefined
                  }
                  rightSub={canSeeMoney && bal !== 0 ? t(bal > 0 ? 'theyOwe' : 'youOwe') : undefined}
                />
              )
            })}
          </List>
        ) : (
          <Empty title={t('noParties')} />
        )}
      </div>
    </Page>
  )
}

export function PartyForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { t } = useT()
  const { canSeeMoney } = useSession()
  const b = useBooks()
  const nav = useNavigate()
  const existing = id ? b.data.parties.find((p) => p.id === id) : undefined
  const opening = id ? live(b.data.party_openings).find((o) => o.party_id === id) : undefined
  const [ready, setReady] = useState(!id)
  const [kind, setKind] = useState<PartyKind>((params.get('kind') as PartyKind) || 'vendor')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [place, setPlace] = useState('')
  const [open, setOpen] = useState('')

  useEffect(() => {
    if (ready || !existing) return
    setKind(existing.kind)
    setName(existing.name)
    setPhone(existing.phone ?? '')
    setPlace(existing.place ?? '')
    setOpen(opening ? String(opening.amount) : '')
    setReady(true)
  }, [ready, existing, opening])

  return (
    <Page title={existing ? t('edit') : t('addNewParty')} back>
      <div className="space-y-5 pt-2">
        <Field label={t('partyType')}>
          {() => (
            <Segmented<PartyKind>
              value={kind}
              onChange={setKind}
              options={[
                { value: 'vendor', label: t('vendor') },
                { value: 'buyer', label: t('buyer') },
                { value: 'both', label: t('both') },
              ]}
            />
          )}
        </Field>
        <Field label={t('name')}>{(fid) => <Input id={fid} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={`${t('phone')} (${t('optional')})`}>
          {(fid) => <Input id={fid} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
        <Field label={`${t('place')} (${t('optional')})`}>{(fid) => <Input id={fid} value={place} onChange={(e) => setPlace(e.target.value)} />}</Field>
        {canSeeMoney && (
          <Field label={t('openingBalance')} hint={t('openingHint')}>
            {(fid) => <NumInput id={fid} inputMode="text" unit="₹" placeholder="0" value={open} onChange={(e) => setOpen(e.target.value)} />}
          </Field>
        )}
      </div>
      <StickyActions>
        <Button
          block
          disabled={!name.trim()}
          onClick={async () => {
            const p: Party = {
              ...(existing ?? newRow<Party>({ kind, name: '', phone: null, place: null, notes: null })),
              kind,
              name: name.trim(),
              phone: phone.trim() || null,
              place: place.trim() || null,
            }
            await save('parties', p)
            const amt = f.parseNum(open)
            if (canSeeMoney && (amt != null || opening)) {
              await save('party_openings', {
                ...(opening ?? newRow<PartyOpening>({ id: p.id, party_id: p.id, amount: 0 })),
                amount: amt ?? 0,
                deleted_at: null,
              })
            }
            nav(`/parties/${p.id}`, { replace: true })
          }}
        >
          {t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

export function PartyDetail() {
  const { id } = useParams()
  const { t, lang } = useT()
  const { canSeeMoney, isManager } = useSession()
  const b = useBooks()
  const p = b.partyById.get(id ?? '')
  if (!p || p.deleted_at)
    return (
      <Page title={t('parties')} back="/parties">
        {null}
      </Page>
    )
  const bal = b.balances.get(p.id)

  type Ev = { key: string; date: string; title: string; sub?: string; amount: number | null; kg?: number; kind: 'in' | 'out' | 'money'; to?: string }
  const ev: Ev[] = []
  for (const l of live(b.data.loads).filter((x) => x.party_id === p.id))
    ev.push({
      key: l.id,
      date: l.date,
      title: t('inward'),
      sub: l.vehicle_no ?? undefined,
      kg: netKg(l),
      amount: canSeeMoney ? loadVendorValue(l, b.data) : null,
      kind: 'in',
      to: `/inward/${l.id}`,
    })
  for (const s of live(b.data.sales).filter((x) => x.party_id === p.id)) {
    const lines = live(b.data.sale_lines).filter((l) => l.sale_id === s.id)
    const rs = lines.map((l) => b.ledger.saleLines.get(l.id))
    ev.push({
      key: s.id,
      date: s.date,
      title: t('outward'),
      sub: s.vehicle_no ?? undefined,
      kg: lines.reduce((a, l) => a + Number(l.weight_kg), 0),
      amount: canSeeMoney && rs.every((r) => r?.value != null) ? rs.reduce((a, r) => a + r!.value!, 0) : null,
      kind: 'out',
      to: `/outward/${s.id}`,
    })
  }
  for (const pay of live(b.data.payments).filter((x) => x.party_id === p.id))
    ev.push({
      key: pay.id,
      date: pay.date,
      title: t(pay.direction === 'paid' ? 'youPaid' : 'theyPaid'),
      sub: [t(pay.mode), pay.note].filter(Boolean).join(' · '),
      amount: Number(pay.amount),
      kind: 'money',
      to: `/parties/pay?edit=${pay.id}`,
    })
  ev.sort((a, c) => c.date.localeCompare(a.date))

  return (
    <Page
      title={p.name}
      back="/parties"
      action={
        <ButtonLink to={`/parties/${p.id}/edit`} variant="ghost">
          <Pencil className="size-4" /> {t('edit')}
        </ButtonLink>
      }
    >
      <p className="px-1 text-steel">{[t(p.kind === 'both' ? 'both' : p.kind), p.place].filter(Boolean).join(' · ')}</p>
      {p.phone && (
        <a href={`tel:${p.phone}`} className="mt-2 inline-flex items-center gap-2 px-1 font-medium text-brand-deep">
          <Phone className="size-4" /> {p.phone}
        </a>
      )}

      {canSeeMoney && bal && (
        <Card className="mt-4 p-5">
          <p className="text-sm text-steel">{bal.balance === 0 ? t('settled') : t(bal.balance > 0 ? 'theyOwe' : 'youOwe')}</p>
          <p className={`font-display text-4xl font-extrabold num ${bal.balance > 0 ? 'text-in' : bal.balance < 0 ? 'text-loss' : ''}`}>
            {f.inr(Math.abs(bal.balance), lang)}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
            {bal.purchases > 0 && <Kv label={t('purchases')} value={f.inr(bal.purchases, lang)} />}
            {bal.sales > 0 && <Kv label={t('salesWord')} value={f.inr(bal.sales, lang)} />}
            {bal.paid > 0 && <Kv label={t('paid')} value={f.inr(bal.paid, lang)} />}
            {bal.received > 0 && <Kv label={t('received')} value={f.inr(bal.received, lang)} />}
            {bal.opening !== 0 && <Kv label={t('openingBalance')} value={f.inr(bal.opening, lang)} />}
          </div>
          {bal.unpriced > 0 && (
            <p className="mt-3 text-sm text-brand-deep">
              <span className="num">{bal.unpriced}</span> {t('needsRate').toLowerCase()}
            </p>
          )}
          <div className="mt-4">
            <ButtonLink to={`/parties/pay?party=${p.id}`} block variant="secondary">
              <IndianRupee className="size-4" /> {t('newPayment')}
            </ButtonLink>
          </div>
        </Card>
      )}

      <Section title={t('history')}>
        {ev.length ? (
          <List>
            {ev.map((e) => (
              <Row
                key={e.key}
                to={e.kind === 'money' && !isManager ? undefined : e.to}
                left={
                  <Dot tone={e.kind}>
                    {e.kind === 'in' ? (
                      <ArrowDownToLine className="size-5" />
                    ) : e.kind === 'out' ? (
                      <ArrowUpFromLine className="size-5" />
                    ) : (
                      <IndianRupee className="size-4" />
                    )}
                  </Dot>
                }
                title={e.title}
                sub={[f.date(e.date, lang), e.sub].filter(Boolean).join(' · ')}
                right={e.kg != null ? f.weight(e.kg, lang) : f.inr(e.amount, lang)}
                rightSub={e.kg != null && canSeeMoney ? (e.amount != null ? f.inr(e.amount, lang) : t('noRate')) : undefined}
              />
            ))}
          </List>
        ) : (
          <Empty title={t('nothingYet')} />
        )}
      </Section>
    </Page>
  )
}

export function PaymentForm() {
  const [params] = useSearchParams()
  const { t, lang } = useT()
  const b = useBooks()
  const nav = useNavigate()
  const editId = params.get('edit')
  const existing = editId ? b.data.payments.find((p) => p.id === editId) : undefined
  const [ready, setReady] = useState(!editId)
  const [partyId, setPartyId] = useState(params.get('party') ?? '')
  const [direction, setDirection] = useState<PaymentDirection>('paid')
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [date, setDate] = useState(f.today())
  const [note, setNote] = useState('')

  useEffect(() => {
    if (ready || !existing) return
    setPartyId(existing.party_id)
    setDirection(existing.direction)
    setAmount(String(existing.amount))
    setMode(existing.mode)
    setDate(existing.date)
    setNote(existing.note ?? '')
    setReady(true)
  }, [ready, existing])

  // Suggest the direction from who the party is.
  useEffect(() => {
    if (existing || !partyId) return
    const p = b.partyById.get(partyId)
    const bal = b.balances.get(partyId)?.balance ?? 0
    if (p?.kind === 'buyer' || bal > 0) setDirection('received')
    else setDirection('paid')
  }, [partyId, existing, b.partyById, b.balances])

  const bal = partyId ? b.balances.get(partyId)?.balance : undefined
  const amt = f.parseNum(amount)

  return (
    <Page title={t('newPayment')} back>
      <div className="space-y-5 pt-2">
        <Field label={t('parties')}>
          {(fid) => (
            <Select id={fid} value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="" disabled>
                {t('parties')}
              </option>
              {b.parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {bal != null && bal !== 0 && (
          <p className={`-mt-3 px-1 text-sm ${bal > 0 ? 'text-in' : 'text-loss'}`}>
            {t(bal > 0 ? 'theyOwe' : 'youOwe')}: <span className="num font-semibold">{f.inr(Math.abs(bal), lang)}</span>
          </p>
        )}
        <Segmented<PaymentDirection>
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'paid', label: t('youPaid') },
            { value: 'received', label: t('theyPaid') },
          ]}
        />
        <Field label={t('amount')}>{(fid) => <NumInput id={fid} unit="₹" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('mode')}>
            {(fid) => (
              <Select id={fid} value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
                {(['cash', 'upi', 'bank', 'cheque', 'other'] as const).map((m) => (
                  <option key={m} value={m}>
                    {t(m)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('date')}>{(fid) => <Input id={fid} type="date" value={date} max={f.today()} onChange={(e) => setDate(e.target.value)} />}</Field>
        </div>
        <Field label={`${t('notes')} (${t('optional')})`}>{(fid) => <Input id={fid} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {existing && (
          <Button
            variant="danger"
            block
            onClick={async () => {
              if (!confirm(t('deleteConfirm'))) return
              await remove('payments', [existing.id])
              nav(`/parties/${existing.party_id}`, { replace: true })
            }}
          >
            {t('delete')}
          </Button>
        )}
      </div>
      <StickyActions>
        <Button
          block
          disabled={!partyId || !(amt != null && amt > 0)}
          onClick={async () => {
            await save('payments', {
              ...(existing ?? newRow<Payment>({ party_id: partyId, date, direction, amount: 0, mode, note: null })),
              party_id: partyId,
              date,
              direction,
              amount: amt!,
              mode,
              note: note.trim() || null,
            })
            nav(`/parties/${partyId}`, { replace: true })
          }}
        >
          {t('save')}
        </Button>
      </StickyActions>
    </Page>
  )
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-steel">{label}</p>
      <p className="font-medium num">{value}</p>
    </div>
  )
}
