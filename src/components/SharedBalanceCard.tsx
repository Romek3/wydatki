import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency } from '../db'
import { formatMoney, newId, todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { computeSharedDebt, getSharedNames } from '../lib/shared'
import { useToast } from './Toast'

export function SharedBalanceCard({ month }: { month: string }) {
  const toast = useToast()
  const { lang } = useI18n()
  const names = getSharedNames(lang)
  const [scope, setScope] = useState<'all' | 'month'>('all')

  const allOk = useLiveQuery(() => db.transactions.where('status').equals('ok').toArray(), [])

  const { hasAnyShared, byCurrency } = useMemo(() => {
    const txs = (allOk ?? []).filter((t) => (scope === 'month' ? t.date.startsWith(month) : true))
    const hasShared = txs.some((t) => (t.split && t.split !== 'personal') || t.paidBy === 'partner')
    const currencies = new Set<Currency>()
    for (const t of txs) {
      if (t.split === 'half' || t.split === 'full') currencies.add(t.currency ?? 'PLN')
    }
    const list = [...currencies].map((cur) => ({
      cur,
      debt: computeSharedDebt(txs.filter((t) => (t.currency ?? 'PLN') === cur)),
    }))
    return { hasAnyShared: hasShared, byCurrency: list }
  }, [allOk, scope, month])

  if (!hasAnyShared && byCurrency.length === 0) return null

  const s =
    lang === 'uk'
      ? {
          title: '🤝 Спільний розрахунок',
          all: 'Увесь час',
          month: 'Місяць',
          settled: 'Усе розраховано',
          owesMe: (who: string) => `${who} винна мені`,
          iOwe: (who: string) => `Я винен: ${who}`,
          settle: '✓ Розрахуватися',
          settleConfirm: (amt: string) => `Додати переказ на ${amt}, щоб обнулити борг?`,
          settledToast: 'Розрахунок збережено',
          note: 'Спільний розрахунок',
        }
      : lang === 'pl'
        ? {
            title: '🤝 Wspólne rozliczenie',
            all: 'Cały czas',
            month: 'Miesiąc',
            settled: 'Wszystko rozliczone',
            owesMe: (who: string) => `${who} jest mi winna`,
            iOwe: (who: string) => `Jestem winien: ${who}`,
            settle: '✓ Rozlicz',
            settleConfirm: (amt: string) => `Dodać przelew na ${amt}, aby wyzerować saldo?`,
            settledToast: 'Rozliczenie zapisane',
            note: 'Rozliczenie wspólne',
          }
        : {
            title: '🤝 Shared balance',
            all: 'All time',
            month: 'Month',
            settled: 'All settled up',
            owesMe: (who: string) => `${who} owes me`,
            iOwe: (who: string) => `I owe ${who}`,
            settle: '✓ Settle up',
            settleConfirm: (amt: string) => `Add a transfer of ${amt} to settle the balance?`,
            settledToast: 'Settlement saved',
            note: 'Shared settlement',
          }

  const settle = async (cur: Currency, debt: number) => {
    const abs = Math.abs(debt)
    if (abs === 0) return
    if (!window.confirm(s.settleConfirm(formatMoney(abs, cur)))) return
    const now = Date.now()
    await db.transactions.add({
      id: newId(),
      date: todayISO(),
      amount: abs,
      categoryId: '',
      note: s.note,
      kind: 'transfer',
      currency: cur,
      paidBy: debt > 0 ? 'partner' : 'me',
      split: 'full',
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    })
    toast(s.settledToast)
  }

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row gap center-v">
        <h3 className="grow" style={{ margin: 0 }}>
          {s.title}
        </h3>
        <div className="segmented" style={{ width: 'auto', fontSize: 11.5 }}>
          <button type="button" className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>
            {s.all}
          </button>
          <button type="button" className={scope === 'month' ? 'active' : ''} onClick={() => setScope('month')}>
            {s.month}
          </button>
        </div>
      </div>

      {byCurrency.length === 0 ? (
        <div className="muted small">{s.settled}</div>
      ) : (
        byCurrency.map(({ cur, debt }) => (
          <div key={cur} className="row gap center-v">
            <div className="grow">
              {debt === 0 ? (
                <div className="muted">{s.settled}</div>
              ) : debt > 0 ? (
                <>
                  <div className="muted small">{s.owesMe(names.partner)}</div>
                  <div className="income" style={{ fontSize: 19, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    +{formatMoney(debt, cur)}
                  </div>
                </>
              ) : (
                <>
                  <div className="muted small">{s.iOwe(names.partner)}</div>
                  <div className="expense" style={{ fontSize: 19, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    −{formatMoney(-debt, cur)}
                  </div>
                </>
              )}
            </div>
            {debt !== 0 && (
              <button className="btn small primary" onClick={() => void settle(cur, debt)}>
                {s.settle}
              </button>
            )}
          </div>
        ))
      )}
    </section>
  )
}
