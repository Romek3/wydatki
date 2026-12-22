import { db, type Recurring, type RecurringFrequency, type Transaction } from '../db'
import { newId, todayISO } from './format'

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function addMonthsClamp(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const targetMonth = m - 1 + months
  const dt = new Date(y, targetMonth, 1)
  const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()
  const dd = String(Math.min(d, lastDay)).padStart(2, '0')
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  return `${dt.getFullYear()}-${mm}-${dd}`
}

export function advanceDate(iso: string, freq: RecurringFrequency, intervalDays = 30): string {
  switch (freq) {
    case 'daily':
      return addDays(iso, 1)
    case 'weekly':
      return addDays(iso, 7)
    case 'monthly':
      return addMonthsClamp(iso, 1)
    case 'yearly':
      return addMonthsClamp(iso, 12)
    case 'custom_days':
      return addDays(iso, Math.max(1, intervalDays))
  }
}

let running = false

/** Sprawdza aktywne автоплатежі і створює прострочені/сьогоднішні транзакції. */
export async function processDueRecurring(): Promise<number> {
  if (running) return 0
  running = true
  try {
    const today = todayISO()
    const items = await db.recurring.toArray()
    const due = items.filter((r) => r.active && r.nextDate <= today)
    if (due.length === 0) return 0

    const accounts = await db.accounts.toArray()
    const accById = new Map(accounts.map((a) => [a.id, a]))
    const toAdd: Transaction[] = []
    const toUpdate: Recurring[] = []
    const now = Date.now()

    for (const r of due) {
      let next = r.nextDate
      let safety = 0
      while (next <= today && safety < 24) {
        const acc = r.accountId ? accById.get(r.accountId) : undefined
        toAdd.push({
          id: newId(),
          date: next,
          amount: r.amount,
          categoryId: r.categoryId,
          note: r.name,
          kind: r.kind,
          currency: r.currency,
          accountId: r.accountId,
          account: acc?.name,
          source: 'manual',
          status: r.mode === 'auto' ? 'ok' : 'review',
          createdAt: now + safety,
          updatedAt: now + safety,
        })
        next = advanceDate(next, r.frequency, r.intervalDays)
        safety++
      }
      toUpdate.push({ ...r, nextDate: next })
    }

    if (toAdd.length > 0) {
      await db.transaction('rw', [db.transactions, db.recurring], async () => {
        await db.transactions.bulkAdd(toAdd)
        await db.recurring.bulkPut(toUpdate)
      })
    }
    return toAdd.length
  } finally {
    running = false
  }
}
