import { useState } from 'react'
import { newRow, save } from '@/lib/db'
import { materialName, type Books } from '@/lib/data'
import { useT } from '@/lib/i18n'
import type { Material, Party, PartyKind } from '@/lib/model'
import { Button, Input, Select } from './ui'

/** Choose a vendor or buyer, or add a new one right here (e.g. a truck at the gate). */
export function PartyPicker({
  books,
  kind,
  value,
  onChange,
  id,
}: {
  books: Books
  kind: 'vendor' | 'buyer'
  value: string
  onChange: (id: string) => void
  id?: string
}) {
  const { t } = useT()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const options = books.parties.filter((p) => p.kind === kind || p.kind === 'both')

  if (adding) {
    return (
      <div className="space-y-2 rounded-xl border border-line bg-card p-3">
        <Input autoFocus placeholder={t('name')} value={name} onChange={(e) => setName(e.target.value)} />
        <Input placeholder={`${t('phone')} (${t('optional')})`} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setAdding(false)}>
            {t('cancel')}
          </Button>
          <Button
            className="flex-1"
            disabled={!name.trim()}
            onClick={async () => {
              const p = newRow<Party>({ kind: kind as PartyKind, name: name.trim(), phone: phone.trim() || null, place: null, notes: null })
              await save('parties', p)
              onChange(p.id)
              setAdding(false)
              setName('')
              setPhone('')
            }}
          >
            {t('add')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <Select id={id} value={value} onChange={(e) => (e.target.value === '__new' ? setAdding(true) : onChange(e.target.value))}>
      <option value="" disabled>
        {t(kind === 'vendor' ? 'pickVendor' : 'pickBuyer')}
      </option>
      {options.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
          {p.place ? ` · ${p.place}` : ''}
        </option>
      ))}
      <option value="__new">+ {t('addNewParty')}</option>
    </Select>
  )
}

export function MaterialSelect({
  books,
  value,
  onChange,
  id,
  hint,
}: {
  books: Books
  value: string
  onChange: (id: string) => void
  id?: string
  hint?: (materialId: string) => string
}) {
  const { t, lang } = useT()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [nameHi, setNameHi] = useState('')

  const close = () => {
    setAdding(false)
    setName('')
    setNameHi('')
  }

  if (adding) {
    const typed = name.trim().toLowerCase()
    // A name already on the list is picked instead of creating a duplicate.
    const same = typed ? books.materials.find((m) => m.name.trim().toLowerCase() === typed || (m.name_hi ?? '').trim() === name.trim()) : undefined
    return (
      <div className="enter space-y-2 rounded-xl border border-line bg-paper p-3">
        <Input autoFocus placeholder={t('materialName')} value={name} onChange={(e) => setName(e.target.value)} />
        <Input lang="hi" placeholder={`${t('hindiName')} (${t('optional')})`} value={nameHi} onChange={(e) => setNameHi(e.target.value)} />
        {same && <p className="px-1 text-sm text-steel">{t('materialExists')}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={close}>
            {t('cancel')}
          </Button>
          <Button
            className="flex-1"
            disabled={!name.trim()}
            onClick={async () => {
              if (same) {
                if (!same.active) await save('materials', { ...same, active: true })
                onChange(same.id)
              } else {
                const m = newRow<Material>({
                  name: name.trim(),
                  name_hi: nameHi.trim() || null,
                  low_stock_kg: 0,
                  sort_order: books.materials.length,
                  active: true,
                })
                await save('materials', m)
                onChange(m.id)
              }
              close()
            }}
          >
            {same ? t('useIt') : t('add')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <Select id={id} value={value} onChange={(e) => (e.target.value === '__new' ? setAdding(true) : onChange(e.target.value))}>
      <option value="" disabled>
        {t('pickMaterial')}
      </option>
      {books.materials
        .filter((m) => m.active || m.id === value)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {materialName(m, lang)}
            {hint ? ` · ${hint(m.id)}` : ''}
          </option>
        ))}
      <option value="__new">+ {t('addNewMaterial')}</option>
    </Select>
  )
}
