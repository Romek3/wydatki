import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

interface Props {
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  leftLabel?: string
  rightLabel?: string
  rightDisabled?: boolean
  /** Tryb iOS: swipe odsłania klikalny przycisk akcji zamiast uruchamiać ją od razu. */
  reveal?: boolean
  className?: string
  children: ReactNode
}

const THRESHOLD = 85
const REVEAL_WIDTH = 88
const REVEAL_OFFSET = 104
const REVEAL_OPEN_AT = 42

let closeCurrentlyOpen: (() => void) | null = null

export function SwipeRow({
  onSwipeLeft,
  onSwipeRight,
  leftLabel,
  rightLabel,
  rightDisabled,
  reveal = false,
  className = '',
  children,
}: Props) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const state = useRef<{ x: number; y: number; startDx: number; lock: 'h' | 'v' | null; active: boolean }>({
    x: 0,
    y: 0,
    startDx: 0,
    lock: null,
    active: false,
  })
  const closeSelfRef = useRef<() => void>(() => {})

  useEffect(() => {
    closeSelfRef.current = () => {
      setDx(0)
      setDragging(false)
    }
    return () => {
      if (closeCurrentlyOpen === closeSelfRef.current) {
        closeCurrentlyOpen = null
      }
    }
  }, [])

  const openTo = (offset: number) => {
    if (closeCurrentlyOpen && closeCurrentlyOpen !== closeSelfRef.current) {
      closeCurrentlyOpen()
    }
    closeCurrentlyOpen = closeSelfRef.current
    setDx(offset)
  }

  const close = () => {
    if (closeCurrentlyOpen === closeSelfRef.current) {
      closeCurrentlyOpen = null
    }
    setDx(0)
  }

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    const target = e.target as HTMLElement | null
    if (!t || t.clientX < 20 || target?.closest('input, select, textarea, .swipe-action-btn')) {
      state.current.active = false
      return
    }
    state.current = { x: t.clientX, y: t.clientY, startDx: dx, lock: null, active: true }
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
      if (st.lock === 'h') {
        if (reveal && closeCurrentlyOpen && closeCurrentlyOpen !== closeSelfRef.current) {
          closeCurrentlyOpen()
          closeCurrentlyOpen = closeSelfRef.current
        }
        setDragging(true)
      }
    }

    if (st.lock === 'v') return
    e.stopPropagation()

    let next = st.startDx + deltaX
    const maxOffset = reveal ? REVEAL_OFFSET + 16 : 135
    if (next > 0 && (!onSwipeRight || rightDisabled)) next = next * 0.28
    if (next < 0 && !onSwipeLeft) next = next * 0.28
    setDx(Math.max(-maxOffset, Math.min(maxOffset, next)))
  }

  const onTouchEnd = () => {
    const st = state.current
    st.active = false
    setDragging(false)
    if (st.lock !== 'h') {
      if (!reveal) setDx(0)
      return
    }

    if (reveal) {
      if (dx >= REVEAL_OPEN_AT && onSwipeRight && !rightDisabled) {
        openTo(REVEAL_OFFSET)
      } else if (dx <= -REVEAL_OPEN_AT && onSwipeLeft) {
        openTo(-REVEAL_OFFSET)
      } else {
        close()
      }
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
    <div
      className={`swipe-wrap ${className}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {reveal ? (
        dx !== 0 && (
          <div className={`swipe-bg reveal ${dx > 0 ? 'right' : 'left'}`}>
            {dx > 0 && onSwipeRight && !rightDisabled ? (
              <button
                type="button"
                className="swipe-action-btn edit"
                style={{ width: REVEAL_WIDTH }}
                onClick={(e) => {
                  e.stopPropagation()
                  close()
                  onSwipeRight()
                }}
              >
                {rightLabel ?? 'Edytuj'}
              </button>
            ) : (
              <span />
            )}
            {dx < 0 && onSwipeLeft ? (
              <button
                type="button"
                className="swipe-action-btn delete"
                style={{ width: REVEAL_WIDTH }}
                onClick={(e) => {
                  e.stopPropagation()
                  close()
                  onSwipeLeft()
                }}
              >
                {leftLabel ?? 'Usuń'}
              </button>
            ) : (
              <span />
            )}
          </div>
        )
      ) : (
        dx !== 0 && (
          <div className={`swipe-bg ${dx > 0 ? 'right' : 'left'} ${readyRight || readyLeft ? 'ready' : ''}`}>
            {dx > 0 ? <span>{rightDisabled ? 'Wybierz kategorię' : (rightLabel ?? '✓ Zatwierdź')}</span> : <span />}
            {dx < 0 ? <span>{leftLabel ?? 'Usuń'}</span> : <span />}
          </div>
        )
      )}
      <div
        className="swipe-content"
        style={{
          transform: dx !== 0 ? `translateX(${dx}px)` : undefined,
          transition: dragging ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onClickCapture={(e) => {
          if (reveal && Math.abs(dx) > 10) {
            e.stopPropagation()
            e.preventDefault()
            close()
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
