import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { AddScreen } from './components/AddScreen'
import { AuthScreen } from './components/AuthScreen'
import { BudgetScreen } from './components/BudgetScreen'
import { SettingsScreen } from './components/SettingsScreen'
import { SharedScreen } from './components/SharedScreen'
import { ToastProvider } from './components/Toast'
import { db, ensureDefaults } from './db'
import { LanguageProvider, useI18n } from './lib/i18n'
import { processDueRecurring } from './lib/recurring'
import { syncAvailable, useSyncState } from './lib/sync'

interface TabDef {
  id: 'add' | 'budget' | 'shared' | 'settings'
  color: string
  icon: ReactNode
}

const TABS: TabDef[] = [
  {
    id: 'add',
    color: '#4cd07d',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    id: 'budget',
    color: '#f59e0b',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="12" width="4" height="8" rx="1" />
        <rect x="10" y="7" width="4" height="13" rx="1" />
        <rect x="16" y="4" width="4" height="16" rx="1" />
      </svg>
    ),
  },
  {
    id: 'shared',
    color: '#a855f7',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3" />
        <path d="M3 19a6 6 0 0 1 12 0" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M16 14.2a5 5 0 0 1 5 4.8" />
      </svg>
    ),
  },
  {
    id: 'settings',
    color: '#38bdf8',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .67.4 1.27 1.01 1.54.3.13.63.19.96.19H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
]

type TabId = TabDef['id']

function AppContent() {
  const { t } = useI18n()
  const [tab, setTab] = useState<TabId>('add')
  const [barExpanded, setBarExpanded] = useState(false)
  const [settingsKey, setSettingsKey] = useState(0)
  const [isScrolling, setIsScrolling] = useState(false)
  const reviewCount = useLiveQuery(() => db.transactions.where('status').equals('review').count(), []) ?? 0

  const barRef = useRef<HTMLElement>(null)
  const lensRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([])
  const dragRef = useRef<{ active: boolean; startX: number; pos: number; prevX: number } | null>(null)
  const collapseTimerRef = useRef<number | undefined>(undefined)
  const scrollTimerRef = useRef<number | undefined>(undefined)

  const expandBar = () => {
    setBarExpanded(true)
    window.clearTimeout(collapseTimerRef.current)
    collapseTimerRef.current = window.setTimeout(() => setBarExpanded(false), 3000)
  }

  const collapseBar = () => {
    window.clearTimeout(collapseTimerRef.current)
    setBarExpanded(false)
  }

  useEffect(() => {
    const onScroll = () => {
      if (collapseTimerRef.current !== undefined) collapseBar()
      setIsScrolling(true)
      window.clearTimeout(scrollTimerRef.current)
      scrollTimerRef.current = window.setTimeout(() => setIsScrolling(false), 450)
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.clearTimeout(collapseTimerRef.current)
      window.clearTimeout(scrollTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const run = async () => {
      if (!syncAvailable) await ensureDefaults()
      await processDueRecurring()
    }
    run().catch(() => {})
  }, [])

  const activeIdx = TABS.findIndex((t) => t.id === tab)

  useEffect(() => {
    if (!dragRef.current?.active && lensRef.current) {
      lensRef.current.style.transform = `translateX(${activeIdx * 100}%)`
    }
  }, [activeIdx])

  const applyLens = (floatPos: number, dragging: boolean, velocity = 0) => {
    barRef.current?.classList.toggle('scrubbing', dragging)
    const lens = lensRef.current
    if (lens) {
      lens.style.transition = dragging ? 'none' : ''
      const stretch = dragging ? Math.min(0.14, Math.abs(velocity) * 0.008) : 0
      lens.style.transform = `translateX(${floatPos * 100}%)${dragging ? ` scale(${1.16 + stretch}, 1.24)` : ''}`
      lens.classList.toggle('dragging', dragging)
    }
    const nearest = Math.round(floatPos)
    btnRefs.current.forEach((btn, i) => {
      if (!btn) return
      btn.classList.toggle('lens-hot', dragging && i === nearest)
      if (dragging) {
        const p = Math.max(0, 1 - Math.abs(i - floatPos))
        btn.style.transition = 'none'
        btn.style.transform = `scale(${1 + p * 0.22}) translateY(${-p * 3}px)`
      } else {
        btn.style.transition = ''
        btn.style.transform = ''
      }
    })
  }

  const posFromX = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 10) return activeIdx
    const slotW = (rect.width - 10) / TABS.length
    const raw = (clientX - rect.left - 5) / slotW - 0.5
    return Math.max(0, Math.min(TABS.length - 1, raw))
  }

  const clearPressed = () => {
    barRef.current?.classList.remove('pressed')
    lensRef.current?.classList.remove('pressed')
    btnRefs.current.forEach((btn) => btn?.classList.remove('pressed-btn'))
  }

  const onBarPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    expandBar()
    const pos = posFromX(e.clientX)
    const pressedIdx = Math.round(pos)
    barRef.current?.classList.add('pressed')
    btnRefs.current[pressedIdx]?.classList.add('pressed-btn')
    if (pressedIdx === activeIdx) lensRef.current?.classList.add('pressed')
    dragRef.current = { active: false, startX: e.clientX, pos, prevX: e.clientX }
  }

  const onBarPointerMove = (e: PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    if (!d.active && Math.abs(e.clientX - d.startX) > 6) {
      d.active = true
      lensRef.current?.classList.remove('pressed')
      btnRefs.current.forEach((btn) => btn?.classList.remove('pressed-btn'))
      barRef.current?.setPointerCapture?.(e.pointerId)
    }
    if (!d.active) return
    const velocity = e.clientX - d.prevX
    d.prevX = e.clientX
    d.pos = posFromX(e.clientX)
    applyLens(d.pos, true, velocity)
  }

  const onBarPointerUp = (e: PointerEvent) => {
    clearPressed()
    expandBar()
    const d = dragRef.current
    if (!d) return
    dragRef.current = null
    if (barRef.current?.hasPointerCapture?.(e.pointerId)) {
      barRef.current.releasePointerCapture(e.pointerId)
    }
    if (!d.active) return
    const targetIdx = Math.round(d.pos)
    applyLens(targetIdx, false)
    const target = TABS[targetIdx]
    if (target) setTab(target.id)
  }

  return (
    <ToastProvider>
      <main className="app">
        {tab === 'add' && <AddScreen />}
        {tab === 'budget' && <BudgetScreen />}
        {tab === 'shared' && <SharedScreen />}
        {tab === 'settings' && <SettingsScreen key={settingsKey} />}
      </main>
      <nav
        ref={barRef}
        className={`tabbar${barExpanded ? ' expanded' : ''}${isScrolling ? ' scrolling' : ''}`}
        onPointerDown={onBarPointerDown}
        onPointerMove={onBarPointerMove}
        onPointerUp={onBarPointerUp}
        onPointerCancel={onBarPointerUp}
      >
        <div ref={lensRef} className="tabbar-lens" aria-hidden="true" />
        {TABS.map((item, idx) => (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[idx] = el
            }}
            style={{ '--tab-color': item.color } as CSSProperties}
            className={activeIdx === idx ? 'active' : ''}
            onClick={() => { if (item.id === 'settings' && tab === 'settings') setSettingsKey((k) => k + 1); setTab(item.id) }}
          >
            <span className="tab-icon-wrap">
              <span className="tab-icon">{item.icon}</span>
              {item.id === 'settings' && reviewCount > 0 && <span className="tab-badge">{reviewCount > 99 ? '99+' : reviewCount}</span>}
            </span>
            <span>{t.tabs[item.id]}</span>
          </button>
        ))}
      </nav>
    </ToastProvider>
  )
}

export default function App() {
  return (
    <LanguageProvider>
      <AppGate />
    </LanguageProvider>
  )
}

function AppGate() {
  const sync = useSyncState()
  if (!sync.authReady) return null
  if (syncAvailable && (!sync.email || sync.passwordRecovery)) return <AuthScreen />
  return <AppContent />
}
