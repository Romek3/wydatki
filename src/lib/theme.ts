export type ThemeMode = 'auto' | 'light' | 'dark'

const KEY = 'wydatki-theme'

export function getThemeMode(): ThemeMode {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' || v === 'auto' ? v : 'auto'
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function applyTheme(mode: ThemeMode) {
  const resolved = resolveTheme(mode)
  document.documentElement.dataset.theme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f2f2f7' : '#121214')
}

export function setThemeMode(mode: ThemeMode) {
  localStorage.setItem(KEY, mode)
  applyTheme(mode)
}

export function initTheme() {
  applyTheme(getThemeMode())
  const mq = window.matchMedia?.('(prefers-color-scheme: light)')
  mq?.addEventListener('change', () => {
    if (getThemeMode() === 'auto') applyTheme('auto')
  })
}
