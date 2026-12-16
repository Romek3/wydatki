import type { Currency } from '../db'
import { getLocale, getTranslations, type Lang } from './i18n'

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  PLN: 'zł',
  EUR: '€',
  CZK: 'Kč',
  USD: '$',
  UAH: '₴',
}

const currencyFmts = new Map<Currency, Intl.NumberFormat>()

export function formatMoney(minorUnits: number, currency: Currency = 'PLN'): string {
  let fmt = currencyFmts.get(currency)
  if (!fmt) {
    fmt = new Intl.NumberFormat('pl-PL', { style: 'currency', currency })
    currencyFmts.set(currency, fmt)
  }
  return fmt.format(minorUnits / 100)
}

/** grosze -> "1 234,56 zł" */
export function formatPLN(grosze: number): string {
  return formatMoney(grosze, 'PLN')
}

/** grosze -> "1234,56" (bez waluty, do pól edycji i CSV) */
export function formatPlain(grosze: number): string {
  return (grosze / 100).toFixed(2).replace('.', ',')
}

/**
 * Parsuje kwotę lub wyrażenie arytmetyczne (+, -, *, /, nawiasy).
 * Akceptuje przecinek lub kropkę dziesiętną. Zwraca grosze (> 0) lub null.
 */
export function parseAmount(input: string): number | null {
  const src = input
    .replace(/\s|zł|€|Kč|\$|₴|PLN|EUR|CZK|USD|UAH/gi, '')
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/,/g, '.')
  if (!src) return null

  let pos = 0
  const peek = () => src[pos] ?? ''

  const parseNumber = (): number | null => {
    const start = pos
    let hasDigit = false
    while (pos < src.length && src[pos] >= '0' && src[pos] <= '9') {
      pos++
      hasDigit = true
    }
    if (peek() === '.') {
      pos++
      while (pos < src.length && src[pos] >= '0' && src[pos] <= '9') {
        pos++
        hasDigit = true
      }
    }
    if (!hasDigit) return null
    const val = Number(src.slice(start, pos))
    return Number.isFinite(val) ? val : null
  }

  const parseFactor = (): number | null => {
    const ch = peek()
    if (ch === '+' || ch === '-') {
      pos++
      const inner = parseFactor()
      return inner === null ? null : ch === '-' ? -inner : inner
    }
    if (ch === '(') {
      pos++
      const inner = parseExpr()
      if (inner === null || peek() !== ')') return null
      pos++
      return inner
    }
    return parseNumber()
  }

  const parseTerm = (): number | null => {
    let left = parseFactor()
    if (left === null) return null
    while (peek() === '*' || peek() === '/') {
      const op = src[pos++]
      const right = parseFactor()
      if (right === null) return null
      if (op === '/') {
        if (right === 0) return null
        left /= right
      } else {
        left *= right
      }
    }
    return left
  }

  const parseExpr = (): number | null => {
    let left = parseTerm()
    if (left === null) return null
    while (peek() === '+' || peek() === '-') {
      const op = src[pos++]
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  const result = parseExpr()
  if (result === null || pos !== src.length || !Number.isFinite(result)) return null
  const grosze = Math.round(result * 100)
  return grosze > 0 && grosze <= 1e9 ? grosze : null
}

export function hasMathOp(input: string): boolean {
  return /[+\-−*×/÷()]/.test(input.trim())
}

export function parseSignedAmount(input: string): number | null {
  const clean = input
    .replace(/\s|zł|€|Kč|\$|₴|PLN|EUR|CZK|USD|UAH/gi, '')
    .replace(/−/g, '-')
    .replace(/,/g, '.')
  if (!/^-?\d+(\.\d{0,2})?$/.test(clean)) return null
  const val = Number(clean)
  if (!Number.isFinite(val)) return null
  return Math.round(val * 100)
}

const pad = (n: number) => String(n).padStart(2, '0')

export function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function currentMonth(): string {
  return todayISO().slice(0, 7)
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function monthRange(month: string): [string, string] {
  return [`${month}-01`, `${month}-31`]
}

const monthFmts = new Map<Lang, Intl.DateTimeFormat>()
const monthNameFmts = new Map<Lang, Intl.DateTimeFormat>()
const dayFmts = new Map<Lang, Intl.DateTimeFormat>()

function getMonthFmt(lang?: Lang) {
  const key = lang ?? 'pl'
  let fmt = monthFmts.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(getLocale(lang), { month: 'long', year: 'numeric' })
    monthFmts.set(key, fmt)
  }
  return fmt
}

function getMonthNameFmt(lang?: Lang) {
  const key = lang ?? 'pl'
  let fmt = monthNameFmts.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(getLocale(lang), { month: 'long' })
    monthNameFmts.set(key, fmt)
  }
  return fmt
}

function getDayFmt(lang?: Lang) {
  const key = lang ?? 'pl'
  let fmt = dayFmts.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(getLocale(lang), { weekday: 'short', day: 'numeric', month: 'long' })
    dayFmts.set(key, fmt)
  }
  return fmt
}

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d || 1)
}

export function formatMonth(month: string, lang?: Lang): string {
  const s = getMonthFmt(lang).format(parseISODate(`${month}-01`))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function formatMonthName(month: string, lang?: Lang): string {
  return getMonthNameFmt(lang).format(parseISODate(`${month}-01`)).toLowerCase()
}

export function formatDay(iso: string, lang?: Lang): string {
  const t = getTranslations(lang)
  if (iso === todayISO()) return t.common.today
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (iso === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return t.common.yesterday
  return getDayFmt(lang).format(parseISODate(iso))
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}
