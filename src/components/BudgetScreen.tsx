import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, getMeta, type Category, type Currency, type Kind, type Transaction } from '../db'
import { exportBackup } from '../lib/backup'
import { useCategories } from '../lib/categories'
import { addMonths, currentMonth, formatMoney, formatMonth, formatMonthName, formatPLN, formatPlain, monthRange, parseAmount, todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { advanceDate } from '../lib/recurring'
import { StatsSheet } from './StatsSheet'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { CatIcon, MonthSwitcher, Sheet } from './ui'

const BACKUP_REMINDER_DAYS = 14

function PlanInput({
  month,
  categoryId,
  value,
  placeholder,
  disabled,
}: {
  month: string
  categoryId: string
  value?: number
  placeholder?: string
  disabled?: boolean
}) {
  const { t } = useI18n()
  const toText = (v?: number) => (v === undefined ? '' : formatPlain(v).replace(/,00$/, ''))
  // Komponent jest montowany z key zależnym od `value`, więc stan startowy zawsze jest aktualny.
  const [str, setStr] = useState(toText(value))

  const commit = async () => {
    if (disabled) return
    const id = `${month}:${categoryId}`
    if (str.trim() === '') {
      if (value !== undefined) await db.budgets.delete(id)
      return
    }
    const v = parseAmount(str)
    if (v === null) setStr(toText(value))
    else if (v !== value) await db.budgets.put({ id, month, categoryId, amount: v })
  }

  return (
    <input
      className="plan-input"
      inputMode="decimal"
      value={disabled ? '' : str}
      placeholder={placeholder ?? t.budget.planPlaceholder}
      disabled={disabled}
      onChange={(e) => setStr(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      onClick={(e) => e.stopPropagation()}
      aria-label={t.budget.planAria}
    />
  )
}

function Progress({ spent, plan, kind }: { spent: number; plan?: number; kind: Kind }) {
  if (!plan) return null
  const pct = spent / plan
  const cls = kind === 'income' ? 'ok' : pct > 1 ? 'over' : pct > 0.85 ? 'near' : 'ok'
  return (
    <div className="progress">
      <div className={`progress-bar ${cls}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
    </div>
  )
}

function statusText(spent: number, plan: number | undefined, kind: Kind, t: ReturnType<typeof useI18n>['t']) {
  if (!plan) return spent > 0 ? t.budget.noPlan : ''
  const diff = plan - spent
  if (kind === 'income') return diff > 0 ? t.budget.missingAmount(formatPLN(diff)) : t.budget.planReached
  return diff >= 0 ? t.budget.remainingAmount(formatPLN(diff)) : t.budget.overPlanAmount(formatPLN(-diff))
}

interface Line {
  cat: Category
  spent: number
  plan?: number
  ownPlan?: number
  childPlanSum?: number
  children: { cat: Category; spent: number; plan?: number }[]
}

export function BudgetScreen() {
  const toast = useToast()
  const { lang, locale, t } = useI18n()
  const { tree, loaded } = useCategories()
  const [month, setMonth] = useState(currentMonth())
  const [editMode, setEditMode] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [viewingCat, setViewingCat] = useState<{ cat: Category; ids: string[] } | null>(null)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [showStats, setShowStats] = useState(false)

  const txs = useLiveQuery(() => {
    const [from, to] = monthRange(month)
    return db.transactions.where('date').between(from, to, true, true).filter((t) => t.status === 'ok').toArray()
  }, [month])
  const monthBudgets = useLiveQuery(() => db.budgets.where('month').equals(month).toArray(), [month])
  const activeRecurring = useLiveQuery(() => db.recurring.filter((r) => r.active).toArray(), [])
  const budgetCount = monthBudgets?.length ?? 0
  const prevMonth = addMonths(month, -1)
  const prevBudgetCount = useLiveQuery(() => db.budgets.where('month').equals(prevMonth).count(), [prevMonth]) ?? 0
  const backupInfo = useLiveQuery(async () => {
    const last = await getMeta<number>('lastBackup')
    const count = await db.transactions.count()
    const stale = !last || Date.now() - last > BACKUP_REMINDER_DAYS * 86_400_000
    return { last, needsBackup: count > 0 && stale }
  }, [])

  const { sections, otherCurrencies } = useMemo(() => {
    const spentBy = new Map<string, number>()
    const otherExp = new Map<Currency, number>()
    const otherInc = new Map<Currency, number>()
    for (const t of txs ?? []) {
      if (t.kind === 'transfer') continue
      const cur = t.currency ?? 'PLN'
      if (cur !== 'PLN') {
        if (t.kind === 'expense') otherExp.set(cur, (otherExp.get(cur) ?? 0) + t.amount)
        else otherInc.set(cur, (otherInc.get(cur) ?? 0) + t.amount)
        continue
      }
      spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.amount)
    }
    const planBy = new Map((monthBudgets ?? []).map((b) => [b.categoryId, b.amount]))

    const build = (kind: Kind) => {
      const lines: Line[] = tree(kind).map((g) => {
        const children = g.children.map((c) => ({ cat: c, spent: spentBy.get(c.id) ?? 0, plan: planBy.get(c.id) }))
        const childPlans = children.filter((c) => c.plan !== undefined)
        const childPlanSum = childPlans.length ? childPlans.reduce((s, c) => s + (c.plan ?? 0), 0) : undefined
        const ownPlan = planBy.get(g.id)
        return {
          cat: g,
          children,
          ownPlan,
          childPlanSum,
          plan: childPlanSum ?? ownPlan,
          spent: (spentBy.get(g.id) ?? 0) + children.reduce((s, c) => s + c.spent, 0),
        }
      })
      return {
        lines,
        spent: lines.reduce((s, l) => s + l.spent, 0),
        plan: lines.reduce((s, l) => s + (l.plan ?? 0), 0),
      }
    }
    return {
      sections: { expense: build('expense'), income: build('income') },
      otherCurrencies: { exp: [...otherExp.entries()], inc: [...otherInc.entries()] },
    }
  }, [txs, monthBudgets, tree])

  const upcomingRecurring = useMemo(() => {
    const [, to] = monthRange(month)
    const today = todayISO()
    let exp = 0
    let inc = 0
    if (to < today) return { exp, inc, count: 0 }
    let count = 0
    const [from] = monthRange(month)
    const startBound = from > today ? from : today
    for (const r of activeRecurring ?? []) {
      if (r.currency !== 'PLN') continue
      let next = r.nextDate
      let safety = 0
      while (next <= to && safety < 60) {
        if (next >= startBound && next > today) {
          if (r.kind === 'expense') exp += r.amount
          else inc += r.amount
          count++
        }
        next = advanceDate(next, r.frequency, r.intervalDays)
        safety++
      }
    }
    return { exp, inc, count }
  }, [activeRecurring, month])

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const copyPrevPlan = async () => {
    if (budgetCount > 0 && !window.confirm(t.budget.copyConfirm(formatMonth(month, lang), formatMonth(prevMonth, lang)))) return
    const prev = await db.budgets.where('month').equals(prevMonth).toArray()
    await db.budgets.bulkPut(prev.map((b) => ({ ...b, id: `${month}:${b.categoryId}`, month })))
    toast(t.budget.copiedPlan(prev.length))
  }

  const needsBackup = backupInfo?.needsBackup

  const { expense, income } = sections
  const balance = income.spent - expense.spent

  const renderSection = (kind: 'expense' | 'income', title: string) => {
    const s = sections[kind]
    return (
      <section className="card">
        <h3 className="day-header">
          <span>{title}</span>
          <span className="muted">
            {formatPLN(s.spent)}
            {s.plan > 0 && ` / ${formatPLN(s.plan)}`}
          </span>
        </h3>
        {s.lines.map((l) => {
          const hasChildren = l.children.length > 0
          const isOpen = expanded.has(l.cat.id) || (editMode && hasChildren)
          const dim = !editMode && l.spent === 0 && !l.plan
          const groupIds = [l.cat.id, ...l.children.map((c) => c.cat.id)]
          return (
            <div key={l.cat.id} className={`budget-line ${dim ? 'dim' : ''}`}>
              <div
                className="budget-row"
                onClick={() => {
                  if (editMode) {
                    if (hasChildren) toggle(l.cat.id)
                  } else if (hasChildren) {
                    toggle(l.cat.id)
                  } else {
                    setViewingCat({ cat: l.cat, ids: groupIds })
                  }
                }}
              >
                <CatIcon cat={l.cat} size={34} />
                <div className="budget-main">
                  <div className="budget-top">
                    <span className="budget-name">
                      {l.cat.name}
                      {hasChildren && <span className="chev">{isOpen ? '▾' : '▸'}</span>}
                    </span>
                    {editMode ? (
                      <PlanInput
                        key={`${month}:${l.cat.id}:${l.childPlanSum ?? l.ownPlan ?? ''}`}
                        month={month}
                        categoryId={l.cat.id}
                        value={l.childPlanSum !== undefined ? undefined : l.ownPlan}
                        disabled={l.childPlanSum !== undefined}
                        placeholder={l.childPlanSum !== undefined ? `Σ ${formatPlain(l.childPlanSum).replace(/,00$/, '')}` : t.budget.planPlaceholder}
                      />
                    ) : (
                      <button
                        type="button"
                        className="budget-amount budget-open-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          setViewingCat({ cat: l.cat, ids: groupIds })
                        }}
                      >
                        <span>
                          {formatPLN(l.spent)}
                          {l.plan !== undefined && <span className="muted"> / {formatPLN(l.plan)}</span>}
                        </span>
                        <span className="budget-chev">›</span>
                      </button>
                    )}
                  </div>
                  {!editMode && <Progress spent={l.spent} plan={l.plan} kind={kind} />}
                  {!editMode && <div className="budget-status">{statusText(l.spent, l.plan, kind, t)}</div>}
                </div>
              </div>
              {isOpen &&
                l.children.map((c) => (
                  <div
                    key={c.cat.id}
                    className={`budget-row child ${!editMode && c.spent === 0 && !c.plan ? 'dim' : ''}`}
                    onClick={() => !editMode && setViewingCat({ cat: c.cat, ids: [c.cat.id] })}
                  >
                    <CatIcon cat={c.cat} size={26} />
                    <div className="budget-main">
                      <div className="budget-top">
                        <span className="budget-name">{c.cat.name}</span>
                        {editMode ? (
                          <PlanInput key={`${month}:${c.cat.id}:${c.plan ?? ''}`} month={month} categoryId={c.cat.id} value={c.plan} />
                        ) : (
                          <span className="budget-amount budget-open-btn">
                            <span>
                              {formatPLN(c.spent)}
                              {c.plan !== undefined && <span className="muted"> / {formatPLN(c.plan)}</span>}
                            </span>
                            <span className="budget-chev">›</span>
                          </span>
                        )}
                      </div>
                      {!editMode && <Progress spent={c.spent} plan={c.plan} kind={kind} />}
                    </div>
                  </div>
                ))}
            </div>
          )
        })}
      </section>
    )
  }

  if (!loaded) return null

  return (
    <div className="screen">
      <MonthSwitcher month={month} onChange={setMonth} />

      {needsBackup && (
        <div className="banner">
          <span>
            {backupInfo?.last
              ? t.budget.lastBackupDate(new Date(backupInfo.last).toLocaleDateString(locale))
              : t.budget.noBackupYet}
          </span>
          <button className="btn small" onClick={() => exportBackup().then((ok) => ok && toast(t.common.backupSaved))}>
            {t.budget.makeBackup}
          </button>
        </div>
      )}

      <div className="summary-cards">
        <div className="summary-card">
          <span className="label">{t.common.expenses}</span>
          <span className="value expense">{formatPLN(expense.spent)}</span>
          {expense.plan > 0 && <span className="sub">{t.budget.fromPlan(formatPLN(expense.plan))}</span>}
          <Progress spent={expense.spent} plan={expense.plan || undefined} kind="expense" />
        </div>
        <div className="summary-card">
          <span className="label">{t.common.incomes}</span>
          <span className="value income">{formatPLN(income.spent)}</span>
          {income.plan > 0 && <span className="sub">{t.budget.fromPlan(formatPLN(income.plan))}</span>}
        </div>
        <div className="summary-card">
          <span className="label">{t.budget.balance}</span>
          <span className={`value ${balance >= 0 ? 'income' : 'expense'}`}>{formatPLN(balance)}</span>
        </div>
      </div>

      {(expense.plan > 0 || upcomingRecurring.count > 0) && month >= currentMonth() && (() => {
        const freeAmount =
          expense.plan > 0
            ? expense.plan - expense.spent - upcomingRecurring.exp
            : balance + upcomingRecurring.inc - upcomingRecurring.exp
        const title =
          expense.plan > 0
            ? lang === 'uk'
              ? 'Вільно до кінця місяця (за планом)'
              : lang === 'pl'
                ? 'Wolne do końca miesiąca (wg planu)'
                : 'Left until end of month (plan)'
            : lang === 'uk'
              ? 'Прогноз залишку (з автоплатежами)'
              : lang === 'pl'
                ? 'Prognoza salda (z cyklicznymi)'
                : 'Projected balance (with recurring)'
        const recHint =
          lang === 'uk'
            ? `Очікувані автоплатежі до кінця місяця: −${formatPLN(upcomingRecurring.exp)}`
            : lang === 'pl'
              ? `Zaplanowane płatności cykliczne: −${formatPLN(upcomingRecurring.exp)}`
              : `Upcoming recurring expenses: −${formatPLN(upcomingRecurring.exp)}`
        return (
          <section className="card" style={{ padding: '12px 14px' }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: 13 }}>
                {title}
              </span>
              <strong className={freeAmount >= 0 ? 'income' : 'expense'}>{formatPLN(freeAmount)}</strong>
            </div>
            {upcomingRecurring.exp > 0 && (
              <div className="hint" style={{ marginTop: 4 }}>
                {recHint}
              </div>
            )}
          </section>
        )
      })()}

      {(otherCurrencies.exp.length > 0 || otherCurrencies.inc.length > 0) && (
        <div className="hint multi-totals">
          <span>{t.common.otherCurrencies}:</span>
          {otherCurrencies.exp.map(([cur, amt]) => (
            <span key={`e-${cur}`} className="expense">
              −{formatMoney(amt, cur)}
            </span>
          ))}
          {otherCurrencies.inc.map(([cur, amt]) => (
            <span key={`i-${cur}`} className="income">
              +{formatMoney(amt, cur)}
            </span>
          ))}
        </div>
      )}

      <div className="row gap">
        <button className={`btn grow ${editMode ? 'primary' : ''}`} onClick={() => setEditMode((e) => !e)}>
          {editMode ? t.common.done : t.budget.editPlan}
        </button>
        {!editMode && (
          <button className="btn" onClick={() => setShowStats(true)} aria-label="Stats">
            📊 {lang === 'uk' ? 'Статистика' : lang === 'pl' ? 'Statystyki' : 'Stats'}
          </button>
        )}
        {(editMode || budgetCount === 0) && prevBudgetCount > 0 && (
          <button className="btn grow" onClick={copyPrevPlan}>
            {t.budget.copyFrom(formatMonthName(prevMonth, lang))}
          </button>
        )}
      </div>
      {editMode && <p className="hint">{t.budget.editHint}</p>}

      {renderSection('expense', t.common.expenses)}
      {renderSection('income', t.common.incomes)}

      {viewingCat && (
        <Sheet title={`${viewingCat.cat.icon} ${viewingCat.cat.name} · ${formatMonth(month, lang)}`} onClose={() => setViewingCat(null)}>
          {(() => {
            const idSet = new Set(viewingCat.ids)
            const list = (txs ?? [])
              .filter((tx) => tx.kind !== 'transfer' && idSet.has(tx.categoryId))
              .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
            if (list.length === 0) return <p className="empty">{t.tx.emptyMonth}</p>
            return (
              <div className="stack" style={{ gap: 2 }}>
                {list.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onClick={() => setEditingTx(tx)} />
                ))}
              </div>
            )
          })()}
        </Sheet>
      )}
      {editingTx && <TransactionEditor tx={editingTx} onClose={() => setEditingTx(null)} />}
      {showStats && <StatsSheet baseMonth={month} onClose={() => setShowStats(false)} />}
    </div>
  )
}
