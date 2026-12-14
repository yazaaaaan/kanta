/** The Kanta mark: a geometric क (first letter of कांटा) built from a bar, a stem, a ring and a hook.
 *  Same geometry as design/logo/kit/kanta-symbol.svg, cropped to its own bounds. */
export function KaMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="40 46 176 160" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} fill="currentColor">
      {title && <title>{title}</title>}
      <rect x="40" y="46" width="176" height="28" />
      <rect x="128" y="74" width="28" height="132" />
      <path fillRule="evenodd" d="M64 132a36 36 0 1 0 72 0a36 36 0 1 0 -72 0Z M86 132a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z" />
      <path d="M156 86 A48 48 0 0 1 189.9 167.9 L170.1 148.1 A20 20 0 0 0 156 114 Z" />
    </svg>
  )
}

/** Horizontal lockup for the app header: mark in brand blue, name in ink. */
export function Logo() {
  return (
    <span className="flex items-center gap-2" aria-label="Kanta">
      <KaMark className="h-[1.35rem] w-auto text-brand" />
      <span className="font-display text-lg font-bold tracking-tight" aria-hidden>
        Kanta
      </span>
    </span>
  )
}
