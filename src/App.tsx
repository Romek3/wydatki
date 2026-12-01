import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react'
import { AddScreen } from './components/AddScreen'
import { BudgetScreen } from './components/BudgetScreen'
import { ImportScreen } from './components/ImportScreen'
import { SettingsScreen } from './components/SettingsScreen'
import { ToastProvider } from './components/Toast'
import { TransactionsScreen } from './components/TransactionsScreen'
import { db, ensureDefaultRules } from './db'

interface TabDef {
  id: 'add' | 'list' | 'import' | 'budget' | 'settings'
  label: string
  color: string
  icon: ReactNode
}

const TABS: TabDef[] = [
  {
    id: 'add',
    label: 'Dodaj',
    color: '#4cd07d',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    id: 'list',
    label: 'Transakcje',
    color: '#4b8df8',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 6h13M8 12h13M8 18h13" />
        <circle cx="4" cy="6" r="1" fill="currentColor" />
        <circle cx="4" cy="12" r="1" fill="currentColor" />
        <circle cx="4" cy="18" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'import',
    label: 'Import',
    color: '#a855f7',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v11m0 0-4-4m4 4 4-4" />
        <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </svg>
    ),
  },
  {
    id: 'budget',
    label: 'Budżet',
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
    id: 'settings',
    label: 'Ustawienia',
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

export default function App() {
  const [tab, setTab] = useState<TabId>('add')
  const reviewCount = useLiveQuery(() => db.transactions.where('status').equals('review').count(), []) ?? 0

  const barRef = useRef<HTMLElement>(null)
  const lensRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([])
  const dragPosRef = useRef<number | null>(null)

  useEffect(() => {
    ensureDefaultRules().catch(() => {})
  }, [])

  const activeIdx = TABS.findIndex((t) => t.id === tab)

  useEffect(() => {
    if (dragPosRef.current === null && lensRef.current) {
      lensRef.current.style.transform = `translateX(${activeIdx * 100}%)`
    }
  }, [activeIdx])

  const applyLens = (floatPos: number, dragging: boolean) => {
    barRef.current?.classList.toggle('scrubbing', dragging)
    const lens = lensRef.current
    if (lens) {
      lens.style.transition = dragging ? 'none' : ''
      lens.style.transform = `translateX(${floatPos * 100}%)${dragging ? ' scale(1.12, 1.18)' : ''}`
      lens.classList.toggle('dragging', dragging)
    }
    const nearest = Math.round(floatPos)
    btnRefs.current.forEach((btn, i) => {
      if (!btn) return
      btn.classList.toggle('lens-hot', dragging && i === nearest)
      if (dragging) {
        const p = Math.max(0, 1 - Math.abs(i - floatPos))
        btn.style.transition = 'none'
        btn.style.transform = `scale(${1 + p * 0.24}) translateY(${-p * 3}px)`
      } else {
        btn.style.transition = ''
        btn.style.transform = ''
      }
    })
  }

  const posFromTouch = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 10) return activeIdx
    const slotW = (rect.width - 10) / TABS.length
    const raw = (clientX - rect.left - 5) / slotW - 0.5
    return Math.max(0, Math.min(TABS.length - 1, raw))
  }

  const onBarTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    if (!t) return
    const pos = posFromTouch(t.clientX)
    dragPosRef.current = pos
    applyLens(pos, true)
  }

  const onBarTouchMove = (e: TouchEvent) => {
    if (dragPosRef.current === null) return
    const t = e.touches[0]
    if (!t) return
    const pos = posFromTouch(t.clientX)
    dragPosRef.current = pos
    applyLens(pos, true)
  }

  const onBarTouchEnd = () => {
    const pos = dragPosRef.current
    if (pos === null) return
    dragPosRef.current = null
    const targetIdx = Math.round(pos)
    applyLens(targetIdx, false)
    const target = TABS[targetIdx]
    if (target) setTab(target.id)
  }

  return (
    <ToastProvider>
      <main className="app">
        {tab === 'add' && <AddScreen />}
        {tab === 'list' && <TransactionsScreen />}
        {tab === 'import' && <ImportScreen />}
        {tab === 'budget' && <BudgetScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <nav
        ref={barRef}
        className="tabbar"
        onTouchStart={onBarTouchStart}
        onTouchMove={onBarTouchMove}
        onTouchEnd={onBarTouchEnd}
        onTouchCancel={onBarTouchEnd}
      >
        <div ref={lensRef} className="tabbar-lens" aria-hidden="true" />
        {TABS.map((t, idx) => (
          <button
            key={t.id}
            ref={(el) => {
              btnRefs.current[idx] = el
            }}
            style={{ '--tab-color': t.color } as CSSProperties}
            className={activeIdx === idx ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            <span className="tab-icon-wrap">
              <span className="tab-icon">{t.icon}</span>
              {t.id === 'import' && reviewCount > 0 && <span className="tab-badge">{reviewCount > 99 ? '99+' : reviewCount}</span>}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </ToastProvider>
  )
}
