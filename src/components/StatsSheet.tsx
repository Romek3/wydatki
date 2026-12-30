import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency } from '../db'
import { useCategories } from '../lib/categories'
import { addMonths, formatDay, formatMoney, formatMonthName, monthRange } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { CatIcon, Sheet } from './ui'

const PERIODS = [1, 3, 6, 12] as const
type Period = (typeof PERIODS)[number]

export function StatsSheet({ baseMonth, initialKind = 'expense', onClose }: { baseMonth: string; initialKind?: 'expense' | 'income'; onClose: () => void }) {
  const { lang } = useI18n()
  const { byId } = useCategories()
  const [kind, setKind] = useState<'expense' | 'income'>(initialKind)
  const [period, setPeriod] = useState<Period>(1)
  const [currency, setCurrency] = useState<Currency>('PLN')

  const months = useMemo(() => {
    const arr: string[] = []
    for (let i = period - 1; i >= 0; i--) {
      arr.push(addMonths(baseMonth, -i))
    }
    return arr
  }, [baseMonth, period])

  const [from] = monthRange(months[0])
  const [, to] = monthRange(months[months.length - 1])
  const prevStartMonth = addMonths(months[0], -period)
  const prevEndMonth = addMonths(months[0], -1)
  const [prevFrom] = monthRange(prevStartMonth)
  const [, prevTo] = monthRange(prevEndMonth)

  const txs = useLiveQuery(
    () => db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok' && t.kind === kind).toArray(),
    [from, to, kind],
  )
  const prevTxs = useLiveQuery(
    () => db.transactions.where('date').between(prevFrom, prevTo, true, true).filter((t) => t.status === 'ok' && t.kind === kind).toArray(),
    [prevFrom, prevTo, kind],
  )

  const currencies = useMemo(() => {
    const set = new Set<Currency>(['PLN'])
    for (const tx of txs ?? []) set.add(tx.currency ?? 'PLN')
    return [...set]
  }, [txs])

  const activeCurrency = currencies.includes(currency) ? currency : currencies[0]

  const { slices, total, prevTotal, monthlyTotals, maxMonthly, topExpenses } = useMemo(() => {
    const byCat = new Map<string, number>()
    const prevByCat = new Map<string, number>()
    const byMonth = new Map<string, number>()
    for (const m of months) byMonth.set(m, 0)
    let sum = 0
    let prevSum = 0
    const curTxs = []

    for (const tx of txs ?? []) {
      const cur = tx.currency ?? 'PLN'
      if (cur !== activeCurrency) continue
      curTxs.push(tx)
      const cat = byId.get(tx.categoryId)
      const rootId = cat?.parentId ?? cat?.id ?? '__other__'
      byCat.set(rootId, (byCat.get(rootId) ?? 0) + tx.amount)
      const m = tx.date.slice(0, 7)
      byMonth.set(m, (byMonth.get(m) ?? 0) + tx.amount)
      sum += tx.amount
    }

    for (const tx of prevTxs ?? []) {
      const cur = tx.currency ?? 'PLN'
      if (cur !== activeCurrency) continue
      const cat = byId.get(tx.categoryId)
      const rootId = cat?.parentId ?? cat?.id ?? '__other__'
      prevByCat.set(rootId, (prevByCat.get(rootId) ?? 0) + tx.amount)
      prevSum += tx.amount
    }

    const list = [...byCat.entries()]
      .map(([id, amount]) => {
        const cat = byId.get(id)
        const prevAmt = prevByCat.get(id) ?? 0
        const delta = prevAmt > 0 ? amount - prevAmt : undefined
        const deltaPct = prevAmt > 0 ? ((amount - prevAmt) / prevAmt) * 100 : undefined
        return {
          id,
          name: cat?.name ?? (lang === 'uk' ? 'Інше' : lang === 'pl' ? 'Inne' : 'Other'),
          icon: cat?.icon ?? '⭐',
          color: cat?.color ?? '#8a8a8e',
          amount,
          delta,
          deltaPct,
          pct: sum > 0 ? (amount / sum) * 100 : 0,
        }
      })
      .sort((a, b) => b.amount - a.amount)

    const mTotals = months.map((m) => ({ month: m, amount: byMonth.get(m) ?? 0 }))
    const maxM = Math.max(1, ...mTotals.map((x) => x.amount))
    const top = [...curTxs].sort((a, b) => b.amount - a.amount).slice(0, 5)

    return { slices: list, total: sum, prevTotal: prevSum, monthlyTotals: mTotals, maxMonthly: maxM, topExpenses: top }
  }, [txs, prevTxs, activeCurrency, byId, months, lang])

  // SVG Donut math
  const size = 180
  const stroke = 24
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r

  let accOffset = 0
  const arcs = slices.map((s) => {
    const dash = total > 0 ? (s.amount / total) * circumference : 0
    const offset = -accOffset
    accOffset += dash
    return { ...s, dash, offset }
  })

  const isIncome = kind === 'income'
  const deltaClass = (d: number) => {
    if (d === 0) return 'muted'
    const good = isIncome ? d > 0 : d < 0
    return good ? 'income' : 'expense'
  }

  const labels = {
    title: isIncome
      ? lang === 'uk'
        ? '📊 Статистика доходів'
        : lang === 'pl'
          ? '📊 Statystyki przychodów'
          : '📊 Income stats'
      : lang === 'uk'
        ? '📊 Статистика витрат'
        : lang === 'pl'
          ? '📊 Statystyki wydatków'
          : '📊 Expense stats',
    expenses: lang === 'uk' ? 'Витрати' : lang === 'pl' ? 'Wydatki' : 'Expenses',
    income: lang === 'uk' ? 'Доходи' : lang === 'pl' ? 'Przychody' : 'Income',
    empty: isIncome
      ? lang === 'uk'
        ? 'Немає доходів за цей період.'
        : lang === 'pl'
          ? 'Brak przychodów w tym okresie.'
          : 'No income for this period.'
      : lang === 'uk'
        ? 'Немає витрат за цей період.'
        : lang === 'pl'
          ? 'Brak wydatków w tym okresie.'
          : 'No expenses for this period.',
    trend: lang === 'uk' ? 'По місяцях' : lang === 'pl' ? 'Według miesięcy' : 'By month',
    top5: isIncome
      ? lang === 'uk'
        ? 'Топ-5 доходів'
        : lang === 'pl'
          ? 'Top 5 przychodów'
          : 'Top 5 income'
      : lang === 'uk'
        ? 'Топ-5 витрат'
        : lang === 'pl'
          ? 'Top 5 wydatków'
          : 'Top 5 expenses',
    vsPrev: lang === 'uk' ? 'до попереднього періоду' : lang === 'pl' ? 'vs poprzedni okres' : 'vs previous period',
    periodLabel: (p: Period) =>
      p === 12
        ? lang === 'uk'
          ? 'Рік'
          : lang === 'pl'
            ? 'Rok'
            : '1 yr'
        : `${p} ${lang === 'uk' ? 'міс' : lang === 'pl' ? 'mies.' : 'mo'}`,
  }

  const totalDelta = prevTotal > 0 ? total - prevTotal : undefined
  const totalDeltaPct = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : undefined

  return (
    <Sheet title={labels.title} onClose={onClose}>
      <div className="segmented" style={{ marginBottom: 10 }}>
        <button type="button" className={kind === 'expense' ? 'active' : ''} onClick={() => setKind('expense')}>
          {labels.expenses}
        </button>
        <button type="button" className={kind === 'income' ? 'active' : ''} onClick={() => setKind('income')}>
          {labels.income}
        </button>
      </div>

      <div className="segmented" style={{ marginBottom: 10 }}>
        {PERIODS.map((p) => (
          <button key={p} type="button" className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>
            {labels.periodLabel(p)}
          </button>
        ))}
      </div>

      {currencies.length > 1 && (
        <div className="segmented" style={{ marginBottom: 12 }}>
          {currencies.map((c) => (
            <button key={c} type="button" className={activeCurrency === c ? 'active' : ''} onClick={() => setCurrency(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {total === 0 ? (
        <p className="empty">{labels.empty}</p>
      ) : (
        <>
          <div className="stats-donut-wrap">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="stats-donut">
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(128,128,128,0.18)" strokeWidth={stroke} />
              {arcs.map((a) => (
                <circle
                  key={a.id}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${Math.max(0, a.dash - 2)} ${circumference}`}
                  strokeDashoffset={a.offset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  strokeLinecap="butt"
                />
              ))}
            </svg>
            <div className="stats-donut-center">
              <span className="stats-donut-total">{formatMoney(total, activeCurrency)}</span>
            </div>
          </div>

          {totalDelta !== undefined && totalDeltaPct !== undefined && (
            <div className="hint" style={{ textAlign: 'center', marginTop: -4, marginBottom: 10 }}>
              <span className={deltaClass(totalDelta)}>
                {totalDelta > 0 ? '+' : '−'}
                {formatMoney(Math.abs(totalDelta), activeCurrency)} ({totalDelta > 0 ? '+' : ''}
                {totalDeltaPct.toFixed(0)}%)
              </span>{' '}
              {labels.vsPrev}
            </div>
          )}

          <div className="stats-list">
            {slices.map((s) => (
              <div key={s.id} className="stats-item">
                <CatIcon cat={{ icon: s.icon, color: s.color }} size={28} />
                <div className="stats-item-main">
                  <div className="stats-item-top">
                    <span className="stats-item-name">{s.name}</span>
                    <span className="stats-item-amt">
                      {formatMoney(s.amount, activeCurrency)} <span className="muted">({s.pct.toFixed(0)}%)</span>
                      {s.delta !== undefined && s.deltaPct !== undefined && s.delta !== 0 && (
                        <span className={deltaClass(s.delta)} style={{ marginLeft: 6, fontSize: 12 }}>
                          {s.delta > 0 ? '+' : ''}
                          {s.deltaPct.toFixed(0)}%
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="progress">
                    <div className="progress-bar" style={{ width: `${s.pct}%`, background: s.color }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {topExpenses.length > 0 && (
            <div className="stats-trend" style={{ marginTop: 14 }}>
              <h4>{labels.top5}</h4>
              {topExpenses.map((tx) => {
                const cat = byId.get(tx.categoryId)
                return (
                  <div key={tx.id} className="row gap center-v" style={{ padding: '6px 0' }}>
                    <CatIcon cat={{ icon: cat?.icon ?? '⭐', color: cat?.color ?? '#8a8a8e' }} size={26} />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {tx.note || cat?.name || '—'}
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {formatDay(tx.date, lang)}
                      </div>
                    </div>
                    <strong className={isIncome ? 'income' : 'expense'}>
                      {isIncome ? '+' : '−'}
                      {formatMoney(tx.amount, activeCurrency)}
                    </strong>
                  </div>
                )
              })}
            </div>
          )}

          {period > 1 && (
            <div className="stats-trend">
              <h4>{labels.trend}</h4>
              {monthlyTotals.map((m) => (
                <div key={m.month} className="stats-bar-row">
                  <span className="stats-bar-label">{formatMonthName(m.month, lang)}</span>
                  <div className="stats-bar-track">
                    <div className="stats-bar-fill" style={{ width: `${(m.amount / maxMonthly) * 100}%` }} />
                  </div>
                  <span className="stats-bar-amt">{formatMoney(m.amount, activeCurrency)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
