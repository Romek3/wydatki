import { useEffect, useRef, type ReactNode, type TouchEvent } from 'react'
import type { Category } from '../db'
import { addMonths, formatMonth } from '../lib/format'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            ✕
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    if (t) touch.current = { x: t.clientX, y: t.clientY }
  }
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0]
    if (!t || !touch.current) return
    if (Math.abs(t.clientX - touch.current.x) > Math.abs(t.clientY - touch.current.y)) {
      e.stopPropagation()
    }
  }
  const onTouchEnd = (e: TouchEvent) => {
    const t = e.changedTouches[0]
    if (!t || !touch.current) return
    const dx = t.clientX - touch.current.x
    const dy = t.clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      e.stopPropagation()
      onChange(addMonths(month, dx < 0 ? 1 : -1))
    }
  }

  return (
    <div className="month-switcher" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <button className="icon-btn" onClick={() => onChange(addMonths(month, -1))} aria-label="Poprzedni miesiąc">
        ‹
      </button>
      <span>{formatMonth(month)}</span>
      <button className="icon-btn" onClick={() => onChange(addMonths(month, 1))} aria-label="Następny miesiąc">
        ›
      </button>
    </div>
  )
}

export function CatIcon({ cat, size = 40 }: { cat?: Pick<Category, 'icon' | 'color'>; size?: number }) {
  return (
    <span
      className="cat-icon"
      style={{ width: size, height: size, fontSize: size * 0.55, background: (cat?.color ?? '#555') + '33', borderColor: cat?.color ?? '#555' }}
    >
      {cat?.icon ?? '?'}
    </span>
  )
}
