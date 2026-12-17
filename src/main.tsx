import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initLang } from './lib/i18n.tsx'
import { initTheme } from './lib/theme.ts'
import { initSync } from './lib/sync.ts'

initTheme()
initLang()
initSync()

// Poproś przeglądarkę, by nie usuwała danych przy braku miejsca.
navigator.storage?.persist?.().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
