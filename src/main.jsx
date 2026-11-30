import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bodoni-moda/latin-500.css'
import '@fontsource/bodoni-moda/latin-700.css'
import '@fontsource/bodoni-moda/latin-500-italic.css'
import '@fontsource/barlow-semi-condensed/latin-400.css'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-700.css'
import './index.css'
import Root from './Root.jsx'

// A new build's service worker claims the page a moment after launch. Reload
// once when that happens in the first seconds, so a fresh deploy shows up on
// the first visit. Later than that a hand may be in play, so it waits.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const launchedAt = Date.now();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (Date.now() - launchedAt < 15000) window.location.reload();
  }, { once: true });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
