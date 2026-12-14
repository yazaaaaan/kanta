import { Plus, Trash2 } from 'lucide-react'
import { uuid } from '@/lib/db'
import type { Books } from '@/lib/data'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import { MaterialSelect } from './Pickers'
import { NumInput } from './ui'

export interface LineDraft {
  id: string
  materialId: string
  kg: string
  rate: string
}

export const blankLine = (): LineDraft => ({ id: uuid(), materialId: '', kg: '', rate: '' })

/** Material + weight (+ rate for owner/admin) rows, used for loads, sorting and sales. */
export function LinesEditor({
  books,
  lines,
  onChange,
  showRate,
  kgPlaceholder,
  materialHint,
  warn,
}: {
  books: Books
  lines: LineDraft[]
  onChange: (lines: LineDraft[]) => void
  showRate: boolean
  kgPlaceholder?: string
  materialHint?: (materialId: string) => string
  /** Message under a line, e.g. "more than in stock". */
  warn?: (line: LineDraft) => string | null
}) {
  const { t, lang } = useT()
  const set = (i: number, patch: Partial<LineDraft>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  return (
    <div className="space-y-3">
      {lines.map((l, i) => {
        const kg = f.parseNum(l.kg)
        const r = f.parseNum(l.rate)
        const w = warn?.(l)
        return (
          <div key={l.id} className="rounded-2xl border border-line bg-card p-3">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <MaterialSelect books={books} value={l.materialId} onChange={(materialId) => set(i, { materialId })} hint={materialHint} />
              </div>
              {lines.length > 1 && (
                <button
                  type="button"
                  aria-label={t('delete')}
                  onClick={() => onChange(lines.filter((_, j) => j !== i))}
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl text-steel active:bg-well"
                >
                  <Trash2 className="size-5" />
                </button>
              )}
            </div>
            <div className={showRate ? 'mt-2 grid grid-cols-2 gap-2' : 'mt-2'}>
              <NumInput
                aria-label={t('weightKg')}
                placeholder={kgPlaceholder ?? '0'}
                unit={t('kgUnit')}
                value={l.kg}
                onChange={(e) => set(i, { kg: e.target.value })}
              />
              {showRate && (
                <NumInput
                  aria-label={t('ratePerKg')}
                  placeholder={t('rate')}
                  unit={t('perKg')}
                  value={l.rate}
                  onChange={(e) => set(i, { rate: e.target.value })}
                />
              )}
            </div>
            {showRate && kg != null && r != null && (
              <p className="mt-2 text-right text-sm text-steel num">
                {f.kg(kg, lang)} × {f.rate(r, lang)} = <span className="font-semibold text-ink">{f.inr(kg * r, lang)}</span>
              </p>
            )}
            {w && <p className="mt-2 text-sm text-loss">{w}</p>}
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => onChange([...lines, blankLine()])}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line font-medium text-steel active:bg-well"
      >
        <Plus className="size-5" /> {t('addMaterial')}
      </button>
    </div>
  )
}
