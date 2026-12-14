import './styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import './lib/install' // listen for the browser's install offer from the first moment
import { reducedMotion } from './lib/motion'

registerSW({ immediate: true })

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
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#f1f4f7')
    el.classList.add('out')
    const remove = () => el.remove()
    el.addEventListener('transitionend', remove, { once: true })
    setTimeout(remove, 500) // in case the transition never runs (tab hidden, reduced motion)
  }
  el.addEventListener('click', out, { once: true })
  setTimeout(out, Math.max(0, (reducedMotion() ? 450 : 1750) - performance.now()))
}
hideSplash()
