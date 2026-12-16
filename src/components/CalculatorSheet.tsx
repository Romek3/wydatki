import { useCallback, useEffect, useState } from 'react'
import type { Currency } from '../db'
import { formatMoney, formatPlain, hasMathOp, parseAmount } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { Sheet } from './ui'

const OPS = ['+', '−', '×', '÷'] as const
type Op = (typeof OPS)[number]

function toCompactPlain(grosze: number): string {
  return formatPlain(grosze).replace(/,00$/, '')
}

export function CalcIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="2" width="16" height="20" rx="3" />
      <path d="M8 6h8" />
      <path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01" />
    </svg>
  )
}

export function CalculatorSheet({
  value,
  currency = 'PLN',
  onApply,
  onClose,
}: {
  value: string
  currency?: Currency
  onApply: (next: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [expr, setExpr] = useState(() =>
    value
      .replace(/\s|zł/gi, '')
      .replace(/-/g, '−')
      .replace(/\*/g, '×')
      .replace(/\//g, '÷')
      .replace(/\./g, ','),
  )

  const parsed = parseAmount(expr)
  const showPreview = parsed !== null && hasMathOp(expr)

  const pushDigit = useCallback((d: string) => {
    setExpr((prev) => (prev === '0' ? d : prev + d))
  }, [])

  const pushComma = useCallback(() => {
    setExpr((prev) => {
      const lastSeg = prev.split(/[+−×÷]/).pop() ?? ''
      if (lastSeg.includes(',')) return prev
      if (prev === '' || /[+−×÷]$/.test(prev)) return `${prev}0,`
      return `${prev},`
    })
  }, [])

  const pushOp = useCallback((op: Op) => {
    setExpr((prev) => {
      if (!prev) return op === '−' ? '−' : ''
      if (/[+−×÷]$/.test(prev)) {
        if (prev.length === 1 && op !== '−') return prev
        return prev.slice(0, -1) + op
      }
      return prev + op
    })
  }, [])

  const clear = useCallback(() => setExpr(''), [])
  const backspace = useCallback(() => setExpr((prev) => prev.slice(0, -1)), [])

  const evaluate = useCallback(() => {
    const res = parseAmount(expr)
    if (res !== null) setExpr(toCompactPlain(res))
  }, [expr])

  const apply = useCallback(() => {
    if (parsed === null) return
    onApply(toCompactPlain(parsed))
    onClose()
  }, [parsed, onApply, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key
      if (k >= '0' && k <= '9') {
        e.preventDefault()
        pushDigit(k)
      } else if (k === ',' || k === '.') {
        e.preventDefault()
        pushComma()
      } else if (k === '+') {
        e.preventDefault()
        pushOp('+')
      } else if (k === '-') {
        e.preventDefault()
        pushOp('−')
      } else if (k === '*') {
        e.preventDefault()
        pushOp('×')
      } else if (k === '/') {
        e.preventDefault()
        pushOp('÷')
      } else if (k === 'Backspace') {
        e.preventDefault()
        backspace()
      } else if (k === 'c' || k === 'C') {
        e.preventDefault()
        clear()
      } else if (k === '=' || k === 'Enter') {
        e.preventDefault()
        if (hasMathOp(expr)) evaluate()
        else apply()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expr, pushDigit, pushComma, pushOp, backspace, clear, evaluate, apply])

  return (
    <Sheet title={t.calc.title} onClose={onClose}>
      <div className="calc-display">
        <div className="calc-expr">{expr || '0'}</div>
        <div className="calc-preview">{showPreview ? `= ${formatMoney(parsed, currency)}` : '\u00A0'}</div>
      </div>

      <div className="calc-grid">
        <button type="button" className="calc-key action" onClick={clear} aria-label={t.calc.clear}>
          C
        </button>
        <button type="button" className="calc-key action" onClick={backspace} aria-label={t.calc.backspace}>
          ⌫
        </button>
        <button type="button" className="calc-key op" onClick={() => pushOp('÷')}>
          ÷
        </button>
        <button type="button" className="calc-key op" onClick={() => pushOp('×')}>
          ×
        </button>

        <button type="button" className="calc-key" onClick={() => pushDigit('7')}>
          7
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('8')}>
          8
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('9')}>
          9
        </button>
        <button type="button" className="calc-key op" onClick={() => pushOp('−')}>
          −
        </button>

        <button type="button" className="calc-key" onClick={() => pushDigit('4')}>
          4
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('5')}>
          5
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('6')}>
          6
        </button>
        <button type="button" className="calc-key op" onClick={() => pushOp('+')}>
          +
        </button>

        <button type="button" className="calc-key" onClick={() => pushDigit('1')}>
          1
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('2')}>
          2
        </button>
        <button type="button" className="calc-key" onClick={() => pushDigit('3')}>
          3
        </button>
        <button type="button" className="calc-key eq" onClick={evaluate}>
          =
        </button>

        <button type="button" className="calc-key zero" onClick={() => pushDigit('0')}>
          0
        </button>
        <button type="button" className="calc-key" onClick={pushComma}>
          ,
        </button>
      </div>

      <button type="button" className="btn primary calc-apply" disabled={parsed === null} onClick={apply}>
        {parsed !== null ? t.calc.apply(formatMoney(parsed, currency)) : t.calc.applyEmpty}
      </button>
    </Sheet>
  )
}
