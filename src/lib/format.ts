const pln = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })

/** grosze -> "1 234,56 zł" */
export function formatPLN(grosze: number): string {
  return pln.format(grosze / 100)
}

/** grosze -> "1234,56" (bez waluty, do pól edycji i CSV) */
export function formatPlain(grosze: number): string {
  return (grosze / 100).toFixed(2).replace('.', ',')
}

/**
 * Parsuje kwotę wpisaną przez użytkownika. Akceptuje przecinek lub kropkę
 * oraz sumowanie: "12,50 + 30" -> 4250 groszy. Zwraca null gdy niepoprawna.
 */
export function parseAmount(input: string): number | null {
  const parts = input.replace(/\s|zł/gi, '').split('+').filter((p) => p !== '')
  if (parts.length === 0) return null
  let total = 0
  for (const p of parts) {
    const clean = p.replace(',', '.')
    if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null
    total += Math.round(parseFloat(clean) * 100)
  }
  return total > 0 ? total : null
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

const monthFmt = new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric' })
const dayFmt = new Intl.DateTimeFormat('pl-PL', { weekday: 'short', day: 'numeric', month: 'long' })

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d || 1)
}

export function formatMonth(month: string): string {
  const s = monthFmt.format(parseISODate(`${month}-01`))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function formatDay(iso: string): string {
  if (iso === todayISO()) return 'Dziś'
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (iso === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return 'Wczoraj'
  return dayFmt.format(parseISODate(iso))
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}
