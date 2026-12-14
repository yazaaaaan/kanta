import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
const KEY = 'kanta.theme'
const listeners = new Set<() => void>()
const media = () => matchMedia('(prefers-color-scheme: dark)')

export function getThemeChoice(): ThemeChoice {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

/** Light or dark right now, after following the phone for "system". */
export function resolvedTheme(choice = getThemeChoice()): 'light' | 'dark' {
  return choice === 'system' ? (media().matches ? 'dark' : 'light') : choice
}

/** Put the theme on <html> and colour the phone's status bar to match. index.html does the same before first paint. */
export function applyTheme() {
  const t = resolvedTheme()
  document.documentElement.dataset.theme = t
  if (!document.getElementById('splash')) setStatusBar()
}
export function setStatusBar() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme() === 'dark' ? '#0b0f14' : '#f1f4f7')
}

export function setThemeChoice(choice: ThemeChoice) {
  if (choice === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, choice)
  applyTheme()
  listeners.forEach((l) => l())
}

if (typeof window !== 'undefined') {
  media().addEventListener('change', () => {
    if (getThemeChoice() === 'system') applyTheme()
  })
}

export function useThemeChoice() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getThemeChoice,
  )
}
