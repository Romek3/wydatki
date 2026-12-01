import { useRef, useState, type ReactNode, type TouchEvent } from 'react'

interface Props {
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  leftLabel?: string
  rightLabel?: string
  rightDisabled?: boolean
  className?: string
  children: ReactNode
}

const THRESHOLD = 85

export function SwipeRow({ onSwipeLeft, onSwipeRight, leftLabel, rightLabel, rightDisabled, className = '', children }: Props) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const state = useRef<{ x: number; y: number; lock: 'h' | 'v' | null; active: boolean }>({ x: 0, y: 0, lock: null, active: false })

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    const target = e.target as HTMLElement | null
    if (!t || t.clientX < 20 || target?.closest('input, select, textarea')) {
      state.current.active = false
      return
    }
    state.current = { x: t.clientX, y: t.clientY, lock: null, active: true }
  }

  const onTouchMove = (e: TouchEvent) => {
    const st = state.current
    if (!st.active) return
    const t = e.touches[0]
    if (!t) return
    const deltaX = t.clientX - st.x
    const deltaY = t.clientY - st.y

    if (!st.lock) {
      if (Math.abs(deltaX) < 10 && Math.abs(deltaY) < 10) return
      st.lock = Math.abs(deltaX) >= Math.abs(deltaY) ? 'h' : 'v'
      if (st.lock === 'h') setDragging(true)
    }

    if (st.lock === 'v') return
    e.stopPropagation()

    let next = deltaX
    if (next > 0 && (!onSwipeRight || rightDisabled)) next = next * 0.28
    if (next < 0 && !onSwipeLeft) next = next * 0.28
    setDx(Math.max(-135, Math.min(135, next)))
  }

  const onTouchEnd = () => {
    const st = state.current
    st.active = false
    setDragging(false)
    if (st.lock !== 'h') {
      setDx(0)
      return
    }
    if (dx >= THRESHOLD && onSwipeRight && !rightDisabled) {
      setDx(0)
      onSwipeRight()
    } else if (dx <= -THRESHOLD && onSwipeLeft) {
      setDx(0)
      onSwipeLeft()
    } else {
      setDx(0)
    }
  }

  const readyRight = dx >= THRESHOLD && !rightDisabled
  const readyLeft = dx <= -THRESHOLD

  return (
    <div className={`swipe-wrap ${className}`} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      {dx !== 0 && (
        <div className={`swipe-bg ${dx > 0 ? 'right' : 'left'} ${readyRight || readyLeft ? 'ready' : ''}`}>
          {dx > 0 ? <span>{rightDisabled ? 'Wybierz kategorię' : (rightLabel ?? '✓ Zatwierdź')}</span> : <span />}
          {dx < 0 ? <span>{leftLabel ?? 'Usuń'}</span> : <span />}
        </div>
      )}
      <div
        className="swipe-content"
        style={{
          transform: dx !== 0 ? `translateX(${dx}px)` : undefined,
          transition: dragging ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  )
}
