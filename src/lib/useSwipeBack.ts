import { useRef, useState, type CSSProperties, type TouchEvent } from 'react'

interface SwipeState {
  startX: number
  startY: number
  startTime: number
  axis: 'none' | 'x' | 'y'
}

export function useSwipeBack(onBack?: () => void) {
  const ref = useRef<SwipeState | null>(null)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [closing, setClosing] = useState(false)

  const reset = () => {
    ref.current = null
    setDragging(false)
    setOffset(0)
  }

  const onTouchStart = (e: TouchEvent) => {
    if (!onBack || closing) return
    const pt = e.touches[0]
    const target = e.target as HTMLElement | null
    if (!pt || target?.closest('input, select, textarea, .swipe-wrap, .swipe-tx-wrap, .month-switcher')) {
      ref.current = null
      return
    }
    ref.current = { startX: pt.clientX, startY: pt.clientY, startTime: performance.now(), axis: 'none' }
  }

  const onTouchMove = (e: TouchEvent) => {
    const s = ref.current
    if (!s || !onBack || closing) return
    const pt = e.touches[0]
    if (!pt) return
    const dx = pt.clientX - s.startX
    const dy = pt.clientY - s.startY

    if (s.axis === 'none') {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return
      if (dx > 0 && dx > Math.abs(dy)) {
        s.axis = 'x'
        setDragging(true)
        setOffset(dx)
      } else {
        s.axis = 'y'
        return
      }
      return
    }

    if (s.axis === 'x') {
      setOffset(Math.max(0, dx))
    }
  }

  const onTouchEnd = (e: TouchEvent) => {
    const s = ref.current
    ref.current = null
    if (!s || !onBack || closing || s.axis !== 'x') {
      if (dragging) reset()
      return
    }
    const pt = e.changedTouches[0]
    const dx = pt ? Math.max(0, pt.clientX - s.startX) : offset
    const dt = Math.max(1, performance.now() - s.startTime)
    const velocity = dx / dt
    const shouldClose = dx >= 90 || (dx >= 48 && velocity > 0.32)

    setDragging(false)
    if (shouldClose) {
      setClosing(true)
      setOffset(window.innerWidth || 400)
      window.setTimeout(() => {
        onBack()
        setClosing(false)
        setOffset(0)
      }, 220)
    } else {
      setOffset(0)
    }
  }

  const onTouchCancel = () => {
    if (ref.current) reset()
  }

  const style: CSSProperties | undefined = onBack
    ? {
        minHeight: 'calc(100dvh - 140px)',
        transform: offset > 0 ? `translateX(${offset}px)` : undefined,
        opacity: closing ? 0 : offset > 0 ? Math.max(0.4, 1 - offset / ((window.innerWidth || 400) * 1.9)) : undefined,
        transition: dragging ? 'none' : 'transform 0.24s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.22s ease',
        willChange: dragging || closing ? 'transform, opacity' : undefined,
      }
    : undefined

  return {
    handlers: onBack ? { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel } : {},
    style,
  }
}
