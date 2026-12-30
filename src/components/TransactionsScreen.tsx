import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { db, type Currency, type Kind, type Transaction } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories } from '../lib/categories'
import { currentMonth, formatDay, formatMoney, monthRange } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { SwipeRow } from './SwipeRow'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { MonthSwitcher } from './ui'

export function TransactionsScreen({ initialKind = 'all', onBack }: { initialKind?: 'all' | Kind; onBack?: () => void } = {}) {
  const toast = useToast()
  const { lang, t } = useI18n()
  const { path, byId: catById, list: catList } = useCategories()
  const { byId: accById, list: accList } = useAccounts()
  const [month, setMonth] = useState(currentMonth())
  const [query, setQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [kindFilter, setKindFilter] = useState<'all' | Kind>(initialKind)
  const [accFilter, setAccFilter] = useState('all')
  const [catFilter, setCatFilter] = useState('all')
  const [curFilter, setCurFilter] = useState<'all' | Currency>('all')
  const [splitFilter, setSplitFilter] = useState<'all' | 'shared' | 'half' | 'full' | 'personal'>('all')
  const [editing, setEditing] = useState<Transaction | null>(null)

  const activeFilterCount =
    (kindFilter !== 'all' ? 1 : 0) +
    (accFilter !== 'all' ? 1 : 0) +
    (catFilter !== 'all' ? 1 : 0) +
    (curFilter !== 'all' ? 1 : 0) +
    (splitFilter !== 'all' ? 1 : 0)

  const resetFilters = () => {
    setKindFilter('all')
    setAccFilter('all')
    setCatFilter('all')
    setCurFilter('all')
    setSplitFilter('all')
  }

  const txs = useLiveQuery(() => {
    const [from, to] = monthRange(month)
    return db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok').toArray()
  }, [month])

  const monthCurrencies = useMemo(() => {
    const set = new Set<Currency>()
    for (const tx of txs ?? []) set.add(tx.currency ?? 'PLN')
    return [...set]
  }, [txs])

  const mainCategories = useMemo(() => catList.filter((c) => !c.parentId), [catList])

  const { days, expByCur, incByCur, count } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (txs ?? []).filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false
      if (accFilter !== 'all' && t.accountId !== accFilter && t.toAccountId !== accFilter) return false
      if (catFilter !== 'all') {
        const cat = catById.get(t.categoryId)
        const rootId = cat?.parentId ?? cat?.id
        if (rootId !== catFilter) return false
      }
      if (curFilter !== 'all' && (t.currency ?? 'PLN') !== curFilter) return false
      if (splitFilter === 'shared' && t.split !== 'half' && t.split !== 'full') return false
      if (splitFilter === 'half' && t.split !== 'half') return false
      if (splitFilter === 'full' && t.split !== 'full') return false
      if (splitFilter === 'personal' && (t.split === 'half' || t.split === 'full')) return false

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
  }, [txs, query, kindFilter, accFilter, catFilter, curFilter, splitFilter, catById, path, accById])

  const fl =
    lang === 'uk'
      ? {
          btn: 'Фільтри',
          reset: 'Скинути',
          all: 'Усі',
          type: 'Тип',
          account: 'Рахунок',
          category: 'Категорія',
          currency: 'Валюта',
          shared: 'Спільні',
          sharedOnly: '50/50 + 100%',
          personal: 'Особисті',
          transfer: 'Перекази',
        }
      : lang === 'pl'
        ? {
            btn: 'Filtry',
            reset: 'Resetuj',
            all: 'Wszystkie',
            type: 'Typ',
            account: 'Konto',
            category: 'Kategoria',
            currency: 'Waluta',
            shared: 'Wspólne',
            sharedOnly: '50/50 + 100%',
            personal: 'Osobiste',
            transfer: 'Transfery',
          }
        : {
            btn: 'Filters',
            reset: 'Reset',
            all: 'All',
            type: 'Type',
            account: 'Account',
            category: 'Category',
            currency: 'Currency',
            shared: 'Shared',
            sharedOnly: '50/50 + 100%',
            personal: 'Personal',
            transfer: 'Transfers',
          }

  const backSwipe = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    if (!onBack) return
    const pt = e.touches[0]
    const target = e.target as HTMLElement | null
    if (!pt || target?.closest('input, select, textarea, .swipe-wrap, .swipe-tx-wrap, .month-switcher')) {
      backSwipe.current = null
      return
    }
    backSwipe.current = { x: pt.clientX, y: pt.clientY }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = backSwipe.current
    backSwipe.current = null
    if (!start || !onBack) return
    const pt = e.changedTouches[0]
    if (!pt) return
    const dx = pt.clientX - start.x
    const dy = Math.abs(pt.clientY - start.y)
    if (dx >= 55 && dx > dy * 1.25) onBack()
  }

  return (
    <div
      className="screen"
      style={onBack ? { minHeight: 'calc(100dvh - 140px)' } : undefined}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => {
        backSwipe.current = null
      }}
    >
      {onBack && (
        <div className="sub-header">
          <button className="back-btn" onClick={onBack}>
            ‹ {t.tabs.add}
          </button>
        </div>
      )}
      <MonthSwitcher month={month} onChange={setMonth} />
      <div className="row gap center-v" style={{ marginBottom: 8 }}>
        <input
          className="search grow"
          style={{ marginBottom: 0 }}
          type="search"
          placeholder={t.tx.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className={`btn small ${showFilters || activeFilterCount > 0 ? 'primary' : ''}`}
          onClick={() => setShowFilters((v) => !v)}
        >
          {fl.btn}
          {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </button>
      </div>

      {showFilters && (
        <section className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
          <div className="row gap" style={{ marginBottom: 8 }}>
            <label className="field grow" style={{ marginBottom: 0 }}>
              <span>{fl.type}</span>
              <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as 'all' | Kind)}>
                <option value="all">{fl.all}</option>
                <option value="expense">{t.common.expenses}</option>
                <option value="income">{t.common.incomes}</option>
                <option value="transfer">{fl.transfer}</option>
              </select>
            </label>
            <label className="field grow" style={{ marginBottom: 0 }}>
              <span>{fl.account}</span>
              <select value={accFilter} onChange={(e) => setAccFilter(e.target.value)}>
                <option value="all">{fl.all}</option>
                {accList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row gap" style={{ marginBottom: activeFilterCount > 0 ? 10 : 0 }}>
            <label className="field grow" style={{ marginBottom: 0 }}>
              <span>{fl.category}</span>
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">{fl.all}</option>
                {mainCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field grow" style={{ marginBottom: 0 }}>
              <span>{fl.shared}</span>
              <select
                value={splitFilter}
                onChange={(e) => setSplitFilter(e.target.value as 'all' | 'shared' | 'half' | 'full' | 'personal')}
              >
                <option value="all">{fl.all}</option>
                <option value="shared">{fl.sharedOnly}</option>
                <option value="half">50/50</option>
                <option value="full">100%</option>
                <option value="personal">{fl.personal}</option>
              </select>
            </label>
            {monthCurrencies.length > 1 && (
              <label className="field" style={{ marginBottom: 0, width: 90 }}>
                <span>{fl.currency}</span>
                <select value={curFilter} onChange={(e) => setCurFilter(e.target.value as 'all' | Currency)}>
                  <option value="all">{fl.all}</option>
                  {monthCurrencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {activeFilterCount > 0 && (
            <button type="button" className="btn small" onClick={resetFilters}>
              {fl.reset}
            </button>
          )}
        </section>
      )}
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
