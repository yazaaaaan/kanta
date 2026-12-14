import './styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import './lib/install' // listen for the browser's install offer from the first moment
import { reducedMotion } from './lib/motion'
import { applyTheme, setStatusBar } from './lib/theme'

applyTheme()

// New versions install by themselves. Look for one at start, whenever the app comes back to the
// front, and every hour, so a deploy reaches phones without anyone reinstalling.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => navigator.onLine && void reg.update().catch(() => undefined)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    setInterval(check, 60 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/** The opening scale lives in index.html. Let it settle (about 1.7s from page start), then fade it out; a tap skips it. */
function hideSplash() {
  const el = document.getElementById('splash')
  if (!el) return
  let done = false
  const out = () => {
    if (done) return
    done = true
    setStatusBar()
    el.classList.add('out')
    const remove = () => el.remove()
    el.addEventListener('transitionend', remove, { once: true })
    setTimeout(remove, 500) // in case the transition never runs (tab hidden, reduced motion)
  }
  el.addEventListener('click', out, { once: true })
  setTimeout(out, Math.max(0, (reducedMotion() ? 450 : 1750) - performance.now()))
}
hideSplash()
