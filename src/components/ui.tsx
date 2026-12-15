import { ChevronLeft, Menu } from 'lucide-react'
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router'

/** Opens the left menu (phone drawer). */
export const openMenu = () => dispatchEvent(new Event('kanta:menu'))

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ── Page frame ─────────────────────────────────────────────────────────── */
export function Page({
  title,
  back,
  action,
  children,
  wide,
}: {
  title: ReactNode
  back?: string | true
  action?: ReactNode
  children: ReactNode
  wide?: boolean
}) {
  const nav = useNavigate()
  return (
    <div className={cx('mx-auto w-full px-4 pb-28 lg:px-10 lg:pb-16', wide ? 'max-w-3xl lg:max-w-5xl' : 'max-w-xl lg:max-w-3xl')}>
      <header className="sticky top-0 z-20 -mx-4 flex min-h-14 items-center gap-2 bg-paper/95 px-4 backdrop-blur safe-top lg:-mx-10 lg:min-h-18 lg:px-10">
        {!back && (
          <button
            type="button"
            aria-label="Menu"
            onClick={openMenu}
            className="-ml-2 flex size-10 items-center justify-center rounded-full active:bg-well lg:hidden"
          >
            <Menu className="size-5" />
          </button>
        )}
        {back && (
          <button
            type="button"
            aria-label="Back"
            onClick={() => (back === true ? nav(-1) : nav(back))}
            className="-ml-2 flex size-10 items-center justify-center rounded-full active:bg-well"
          >
            <ChevronLeft className="size-6" />
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold lg:text-2xl">{title}</h1>
        {action}
      </header>
      <div className="enter">{children}</div>
    </div>
  )
}

export function Section({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('mt-6', className)}>
      {(title || aside) && (
        <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
          {title && <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-steel">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-2xl border border-line bg-card', className)}>{children}</div>
}

/** A tappable row inside a card list. */
export function Row({
  to,
  onClick,
  left,
  title,
  sub,
  right,
  rightSub,
}: {
  to?: string
  onClick?: () => void
  left?: ReactNode
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  rightSub?: ReactNode
}) {
  const inner = (
    <>
      {left}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {sub && <div className="truncate text-sm text-steel">{sub}</div>}
      </div>
      {(right || rightSub) && (
        <div className="shrink-0 text-right">
          {right && <div className="num font-medium">{right}</div>}
          {rightSub && <div className="num text-sm text-steel">{rightSub}</div>}
        </div>
      )}
    </>
  )
  const cls = 'flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-100 active:bg-well'
  if (to)
    return (
      <Link to={to} className={cls}>
        {inner}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    )
  return <div className={cls}>{inner}</div>
}

export function List({ children }: { children: ReactNode }) {
  return <Card className="stagger divide-y divide-line overflow-hidden">{children}</Card>
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-xs text-sm text-steel">{hint}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

/* ── Buttons ────────────────────────────────────────────────────────────── */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
const btn: Record<BtnVariant, string> = {
  primary: 'bg-brand text-on-accent active:bg-brand-press disabled:bg-brand/50',
  secondary: 'border border-line bg-card text-ink active:bg-well disabled:text-steel',
  ghost: 'text-ink active:bg-well',
  danger: 'border border-loss/30 bg-card text-loss active:bg-loss-soft',
}

export function Button({ variant = 'primary', block, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; block?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-transform active:scale-[0.98] disabled:active:scale-100',
        btn[variant],
        block && 'w-full',
        className,
      )}
    />
  )
}

export function ButtonLink({ to, variant = 'primary', block, children }: { to: string; variant?: BtnVariant; block?: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-transform active:scale-[0.98]',
        btn[variant],
        block && 'w-full',
      )}
    >
      {children}
    </Link>
  )
}

/** Save bar pinned above the bottom navigation. */
/** The save bar pinned to the bottom of a form. Rendered on <body> so the screen's entrance motion never moves it. */
export function StickyActions({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur safe-bottom lg:left-64">
      <div className="mx-auto flex max-w-xl gap-3 px-4 py-3 lg:max-w-3xl lg:px-10">{children}</div>
    </div>,
    document.body,
  )
}

/* ── Form fields ────────────────────────────────────────────────────────── */
const fieldCls =
  'block w-full min-h-12 rounded-xl border border-line bg-card px-3.5 text-base outline-none transition-colors placeholder:text-steel/60 focus:border-ink'

export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {error ? <p className="mt-1 text-sm text-loss">{error}</p> : hint ? <p className="mt-1 text-sm text-steel">{hint}</p> : null}
    </div>
  )
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(fieldCls, className)} />
}

/** Numeric entry with a unit; opens the number keypad on phones. */
export function NumInput({ unit, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { unit?: string }) {
  return (
    <div className="relative">
      <input inputMode="decimal" autoComplete="off" {...p} className={cx(fieldCls, 'num text-lg', unit && 'pr-16', className)} />
      {unit && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-steel">{unit}</span>}
    </div>
  )
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...p}
      className={cx(fieldCls, 'appearance-none bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-10', className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236E6A63' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
      }}
    >
      {children}
    </select>
  )
}

export function Textarea(p: InputHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...(p as object)} rows={2} className={cx(fieldCls, 'py-3')} />
}

/** Two or three big choices side by side. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; hint?: ReactNode }[]
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-12 rounded-xl border px-3 py-2.5 text-left transition-colors',
              on ? 'border-ink bg-ink text-paper' : 'border-line bg-card active:bg-well',
            )}
          >
            <span className="block font-semibold">{o.label}</span>
            {o.hint && <span className={cx('mt-0.5 block text-xs', on ? 'text-paper/70' : 'text-steel')}>{o.hint}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function Chip({ tone = 'neutral', children }: { tone?: 'neutral' | 'in' | 'loss' | 'brand'; children: ReactNode }) {
  const tones = {
    neutral: 'bg-well text-steel',
    in: 'bg-in-soft text-in',
    loss: 'bg-loss-soft text-loss',
    brand: 'bg-brand-soft text-brand-deep',
  }
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

/** Small round icon badge for list rows. */
export function Dot({ tone, children }: { tone: 'in' | 'out' | 'money' | 'neutral'; children: ReactNode }) {
  const tones = { in: 'bg-in-soft text-in', out: 'bg-brand-soft text-brand-deep', money: 'bg-well text-ink', neutral: 'bg-well text-steel' }
  return <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-full', tones[tone])}>{children}</span>
}
