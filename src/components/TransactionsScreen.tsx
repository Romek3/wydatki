import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency, type Transaction } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories } from '../lib/categories'
import { currentMonth, formatDay, formatMoney, monthRange } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { SharedBalanceCard } from './SharedBalanceCard'
import { SwipeRow } from './SwipeRow'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { MonthSwitcher } from './ui'

export function TransactionsScreen() {
  const toast = useToast()
  const { lang, t } = useI18n()
  const { path } = useCategories()
  const { byId: accById } = useAccounts()
  const [month, setMonth] = useState(currentMonth())
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)

  const txs = useLiveQuery(() => {
    const [from, to] = monthRange(month)
    return db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok').toArray()
  }, [month])

  const { days, expByCur, incByCur, count } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (txs ?? []).filter((t) => {
      if (!q) return true
      const accName = (t.accountId ? accById.get(t.accountId)?.name : t.account) ?? ''
      const cur = (t.currency ?? 'PLN').toLowerCase()
      return (
        t.note.toLowerCase().includes(q) ||
        path(t.categoryId).toLowerCase().includes(q) ||
        accName.toLowerCase().includes(q) ||
        cur.includes(q) ||
        (t.amount / 100).toFixed(2).includes(q.replace(',', '.'))
      )
    })
    filtered.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    const groups = new Map<string, Transaction[]>()
    const expMap = new Map<Currency, number>()
    const incMap = new Map<Currency, number>()
    for (const t of filtered) {
      const g = groups.get(t.date)
      if (g) g.push(t)
      else groups.set(t.date, [t])
      const cur = t.currency ?? 'PLN'
      if (t.kind === 'expense') expMap.set(cur, (expMap.get(cur) ?? 0) + t.amount)
      else if (t.kind === 'income') incMap.set(cur, (incMap.get(cur) ?? 0) + t.amount)
    }
    return {
      days: [...groups.entries()],
      expByCur: [...expMap.entries()],
      incByCur: [...incMap.entries()],
      count: filtered.length,
    }
  }, [txs, query, path, accById])

  return (
    <div className="screen">
      <MonthSwitcher month={month} onChange={setMonth} />
      <SharedBalanceCard month={month} />
      <input className="search" type="search" placeholder={t.tx.searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="totals-row">
        <span>{t.tx.count(count)}</span>
        <span className="multi-totals">
          {expByCur.map(([cur, amt]) => (
            <span key={`e-${cur}`} className="expense">
              −{formatMoney(amt, cur)}
            </span>
          ))}
          {incByCur.map(([cur, amt]) => (
            <span key={`i-${cur}`} className="income">
              +{formatMoney(amt, cur)}
            </span>
          ))}
        </span>
      </div>

      {txs !== undefined && days.length === 0 && <p className="empty">{t.tx.emptyMonth}</p>}

      {days.map(([date, list]) => {
        const dayExp = new Map<Currency, number>()
        for (const t of list) {
          if (t.kind === 'expense') {
            const cur = t.currency ?? 'PLN'
            dayExp.set(cur, (dayExp.get(cur) ?? 0) + t.amount)
          }
        }
        const dayTotals = [...dayExp.entries()]
        return (
          <section key={date} className="card day-group">
            <h3 className="day-header">
              <span>{formatDay(date, lang)}</span>
              {dayTotals.length > 0 && (
                <span className="muted multi-totals">
                  {dayTotals.map(([cur, amt]) => (
                    <span key={cur}>−{formatMoney(amt, cur)}</span>
                  ))}
                </span>
              )}
            </h3>
            {list.map((tx) => (
              <SwipeRow
                key={tx.id}
                reveal
                className="swipe-tx-wrap"
                rightLabel={t.common.edit}
                onSwipeRight={() => setEditing(tx)}
                leftLabel={t.common.delete}
                onSwipeLeft={async () => {
                  await db.transactions.delete(tx.id)
                  toast(t.tx.deleted, { label: t.common.undo, run: () => db.transactions.add(tx) })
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
