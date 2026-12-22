import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency } from '../db'
import { useCategories } from '../lib/categories'
import { addMonths, formatMoney, formatMonthName, monthRange } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { CatIcon, Sheet } from './ui'

const PERIODS = [1, 3, 6, 12] as const
type Period = (typeof PERIODS)[number]

export function StatsSheet({ baseMonth, onClose }: { baseMonth: string; onClose: () => void }) {
  const { lang } = useI18n()
  const { byId } = useCategories()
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

  const txs = useLiveQuery(
    () => db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok' && t.kind === 'expense').toArray(),
    [from, to],
  )

  const currencies = useMemo(() => {
    const set = new Set<Currency>(['PLN'])
    for (const tx of txs ?? []) set.add(tx.currency ?? 'PLN')
    return [...set]
  }, [txs])

  const activeCurrency = currencies.includes(currency) ? currency : currencies[0]

  const { slices, total, monthlyTotals, maxMonthly } = useMemo(() => {
    const byCat = new Map<string, number>()
    const byMonth = new Map<string, number>()
    for (const m of months) byMonth.set(m, 0)
    let sum = 0

    for (const tx of txs ?? []) {
      const cur = tx.currency ?? 'PLN'
      if (cur !== activeCurrency) continue
      const cat = byId.get(tx.categoryId)
      const rootId = cat?.parentId ?? cat?.id ?? '__other__'
      byCat.set(rootId, (byCat.get(rootId) ?? 0) + tx.amount)
      const m = tx.date.slice(0, 7)
      byMonth.set(m, (byMonth.get(m) ?? 0) + tx.amount)
      sum += tx.amount
    }

    const list = [...byCat.entries()]
      .map(([id, amount]) => {
        const cat = byId.get(id)
        return {
          id,
          name: cat?.name ?? (lang === 'uk' ? 'Інше' : lang === 'pl' ? 'Inne' : 'Other'),
          icon: cat?.icon ?? '⭐',
          color: cat?.color ?? '#8a8a8e',
          amount,
          pct: sum > 0 ? (amount / sum) * 100 : 0,
        }
      })
      .sort((a, b) => b.amount - a.amount)

    const mTotals = months.map((m) => ({ month: m, amount: byMonth.get(m) ?? 0 }))
    const maxM = Math.max(1, ...mTotals.map((x) => x.amount))

    return { slices: list, total: sum, monthlyTotals: mTotals, maxMonthly: maxM }
  }, [txs, activeCurrency, byId, months, lang])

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

  const labels = {
    title: lang === 'uk' ? '📊 Статистика витрат' : lang === 'pl' ? '📊 Statystyki wydatków' : '📊 Expense stats',
    empty: lang === 'uk' ? 'Немає витрат за цей період.' : lang === 'pl' ? 'Brak wydatków w tym okresie.' : 'No expenses for this period.',
    trend: lang === 'uk' ? 'По місяцях' : lang === 'pl' ? 'Według miesięcy' : 'By month',
    periodLabel: (p: Period) =>
      p === 12
        ? lang === 'uk'
          ? 'Рік'
          : lang === 'pl'
            ? 'Rok'
            : '1 yr'
        : `${p} ${lang === 'uk' ? 'міс' : lang === 'pl' ? 'mies.' : 'mo'}`,
  }

  return (
    <Sheet title={labels.title} onClose={onClose}>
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

          <div className="stats-list">
            {slices.map((s) => (
              <div key={s.id} className="stats-item">
                <CatIcon cat={{ icon: s.icon, color: s.color }} size={28} />
                <div className="stats-item-main">
                  <div className="stats-item-top">
                    <span className="stats-item-name">{s.name}</span>
                    <span className="stats-item-amt">
                      {formatMoney(s.amount, activeCurrency)} <span className="muted">({s.pct.toFixed(0)}%)</span>
                    </span>
                  </div>
                  <div className="progress">
                    <div className="progress-bar" style={{ width: `${s.pct}%`, background: s.color }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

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
