import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

export interface SwipeAction {
  key: string
  label: string
  icon?: ReactNode
  tone: 'edit' | 'date' | 'delete'
  onClick: () => void
}

interface Props {
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
  leftLabel?: string
  rightLabel?: string
  rightDisabled?: boolean
  /** Tryb iOS: swipe odsłania klikalny przycisk akcji zamiast uruchamiać ją od razu. */
  reveal?: boolean
  /** Список кнопок, які плавно відкриваються при свайпі вліво (режим iOS). */
  actions?: SwipeAction[]
  className?: string
  children: ReactNode
}

const THRESHOLD = 85
const REVEAL_WIDTH = 88
const REVEAL_OFFSET = 104
const ACTION_BTN_W = 46
const ACTION_GAP = 6
const ACTION_PAD = 8

let closeCurrentlyOpen: (() => void) | null = null

export function SwipeRow({
  onSwipeLeft,
  onSwipeRight,
  leftLabel,
  rightLabel,
  rightDisabled,
  reveal = false,
  actions,
  className = '',
  children,
}: Props) {
  const hasActions = !!actions && actions.length > 0
  const isReveal = reveal || hasActions
  const actionsOffset = hasActions
    ? actions.length * ACTION_BTN_W + (actions.length - 1) * ACTION_GAP + ACTION_PAD * 2
    : REVEAL_OFFSET
  const openAt = hasActions ? Math.min(54, actionsOffset * 0.34) : 42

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
      if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return
      st.lock = Math.abs(deltaX) >= Math.abs(deltaY) ? 'h' : 'v'
      if (st.lock === 'h') {
        if (isReveal && closeCurrentlyOpen && closeCurrentlyOpen !== closeSelfRef.current) {
          closeCurrentlyOpen()
          closeCurrentlyOpen = closeSelfRef.current
        }
        setDragging(true)
      }
    }

    if (st.lock === 'v') return
    e.stopPropagation()

    let next = st.startDx + deltaX
    const canLeft = hasActions || !!onSwipeLeft
    const canRight = !hasActions && !!onSwipeRight && !rightDisabled
    const maxLeft = isReveal ? actionsOffset + 18 : 135
    const maxRight = isReveal ? REVEAL_OFFSET + 16 : 135

    if (next > 0 && !canRight) {
      next = next * 0.22
    } else if (next > maxRight) {
      next = maxRight + (next - maxRight) * 0.22
    }

    if (next < 0 && !canLeft) {
      next = next * 0.22
    } else if (next < -maxLeft) {
      next = -maxLeft + (next + maxLeft) * 0.22
    }

    setDx(next)
  }

  const onTouchEnd = () => {
    const st = state.current
    st.active = false
    setDragging(false)
    if (st.lock !== 'h') {
      if (!isReveal) setDx(0)
      return
    }

    if (hasActions) {
      if (dx <= -openAt) openTo(-actionsOffset)
      else close()
      return
    }

    if (reveal) {
      if (dx >= openAt && onSwipeRight && !rightDisabled) {
        openTo(REVEAL_OFFSET)
      } else if (dx <= -openAt && onSwipeLeft) {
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
  const progress = hasActions ? Math.max(0, Math.min(1, -dx / actionsOffset)) : 0
  const contentTransition = dragging
    ? 'none'
    : 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)'
  const actionTransition = dragging
    ? 'none'
    : 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease'

  return (
    <div
      className={`swipe-wrap ${className}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {hasActions ? (
        <div
          className="swipe-bg reveal swipe-actions-bg"
          style={{
            padding: `4px ${ACTION_PAD}px`,
            pointerEvents: dx <= -24 ? 'auto' : 'none',
          }}
        >
          <span />
          <div className="swipe-actions-group" style={{ gap: ACTION_GAP }}>
            {actions.map((action, idx) => {
              const step = idx / Math.max(1, actions.length)
              const local = Math.max(0, Math.min(1, (progress - step * 0.28) / (1 - step * 0.28)))
              const scale = 0.72 + local * 0.28
              const shiftX = (1 - local) * 18
              return (
                <button
                  key={action.key}
                  type="button"
                  aria-label={action.label}
                  className={`swipe-action-btn icon-only ${action.tone}`}
                  style={{
                    width: ACTION_BTN_W,
                    opacity: local,
                    transform: `translateX(${shiftX}px) scale(${scale})`,
                    transition: actionTransition,
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    close()
                    action.onClick()
                  }}
                >
                  {action.icon ?? action.label}
                </button>
              )
            })}
          </div>
        </div>
      ) : reveal ? (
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
          transition: contentTransition,
        }}
        onClickCapture={(e) => {
          if (isReveal && Math.abs(dx) > 10) {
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
