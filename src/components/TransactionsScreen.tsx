import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Transaction } from '../db'
import { useCategories } from '../lib/categories'
import { currentMonth, formatDay, formatPLN, monthRange } from '../lib/format'
import { SwipeRow } from './SwipeRow'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { MonthSwitcher } from './ui'

export function TransactionsScreen() {
  const toast = useToast()
  const { path } = useCategories()
  const [month, setMonth] = useState(currentMonth())
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)

  const txs = useLiveQuery(() => {
    const [from, to] = monthRange(month)
    return db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok').toArray()
  }, [month])

  const { days, expenses, income, count } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (txs ?? []).filter(
      (t) => !q || t.note.toLowerCase().includes(q) || path(t.categoryId).toLowerCase().includes(q) || (t.amount / 100).toFixed(2).includes(q.replace(',', '.')),
    )
    filtered.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    const groups = new Map<string, Transaction[]>()
    for (const t of filtered) {
      const g = groups.get(t.date)
      if (g) g.push(t)
      else groups.set(t.date, [t])
    }
    return {
      days: [...groups.entries()],
      expenses: filtered.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0),
      income: filtered.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0),
      count: filtered.length,
    }
  }, [txs, query, path])

  return (
    <div className="screen">
      <MonthSwitcher month={month} onChange={setMonth} />
      <input className="search" type="search" placeholder="Szukaj: notatka, kategoria, kwota" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="totals-row">
        <span>{count} transakcji</span>
        <span className="expense">−{formatPLN(expenses)}</span>
        {income > 0 && <span className="income">+{formatPLN(income)}</span>}
      </div>

      {txs !== undefined && days.length === 0 && <p className="empty">Brak transakcji w tym miesiącu.</p>}

      {days.map(([date, list]) => {
        const dayTotal = list.reduce((s, t) => s + (t.kind === 'expense' ? t.amount : 0), 0)
        return (
          <section key={date} className="card day-group">
            <h3 className="day-header">
              <span>{formatDay(date)}</span>
              {dayTotal > 0 && <span className="muted">−{formatPLN(dayTotal)}</span>}
            </h3>
            {list.map((tx) => (
              <SwipeRow
                key={tx.id}
                className="swipe-tx-wrap"
                leftLabel="Usuń"
                onSwipeLeft={async () => {
                  await db.transactions.delete(tx.id)
                  toast('Usunięto transakcję', { label: 'Cofnij', run: () => db.transactions.add(tx) })
                }}
              >
                <TransactionRow tx={tx} onClick={() => setEditing(tx)} />
              </SwipeRow>
            ))}
          </section>
        )
      })}

      {editing && <TransactionEditor tx={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
