import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency } from '../db'
import { currentMonth, formatMoney, newId, todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { computeSharedDebt, getSharedNames, setSharedNames } from '../lib/shared'
import { useToast } from './Toast'
import { MonthSwitcher } from './ui'

export function SharedScreen() {
  const toast = useToast()
  const { lang } = useI18n()
  const [month, setMonth] = useState(currentMonth())
  const [scope, setScope] = useState<'all' | 'month'>('all')
  const [names, setNames] = useState(() => getSharedNames(lang))
  const [meDraft, setMeDraft] = useState(names.me)
  const [partnerDraft, setPartnerDraft] = useState(names.partner)

  const allOk = useLiveQuery(() => db.transactions.where('status').equals('ok').toArray(), [])

  const { byCurrency } = useMemo(() => {
    const txs = (allOk ?? []).filter((t) => (scope === 'month' ? t.date.startsWith(month) : true))
    const currencies = new Set<Currency>()
    for (const t of txs) {
      if (t.split === 'half' || t.split === 'full') currencies.add(t.currency ?? 'PLN')
    }
    const list = [...currencies].map((cur) => ({
      cur,
      debt: computeSharedDebt(txs.filter((t) => (t.currency ?? 'PLN') === cur)),
    }))
    return { byCurrency: list }
  }, [allOk, scope, month])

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
          namesTitle: 'Імена учасників',
          meLabel: 'Моє ім’я',
          partnerLabel: 'Ім’я партнерки',
          saveNames: 'Зберегти імена',
          namesSaved: 'Імена збережено',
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
            namesTitle: 'Imiona',
            meLabel: 'Moje imię',
            partnerLabel: 'Imię partnerki',
            saveNames: 'Zapisz imiona',
            namesSaved: 'Imiona zapisane',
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
            namesTitle: 'Names',
            meLabel: 'My name',
            partnerLabel: 'Partner name',
            saveNames: 'Save names',
            namesSaved: 'Names saved',
          }

  const settle = async (cur: Currency, debt: number) => {
    const abs = Math.abs(debt)
    if (abs === 0) return
    if (!window.confirm(s.settleConfirm(formatMoney(abs, cur)))) return
    const now = Date.now()
    const fromName = debt > 0 ? names.partner : names.me
    const toName = debt > 0 ? names.me : names.partner
    await db.transactions.add({
      id: newId(),
      date: todayISO(),
      amount: abs,
      categoryId: '',
      note: s.note,
      kind: 'transfer',
      currency: cur,
      account: fromName,
      toAccountName: toName,
      paidBy: debt > 0 ? 'partner' : 'me',
      split: 'full',
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    })
    toast(s.settledToast)
  }

  const saveNames = () => {
    const next = {
      me: meDraft.trim() || names.me,
      partner: partnerDraft.trim() || names.partner,
    }
    setSharedNames(next)
    setNames(next)
    setMeDraft(next.me)
    setPartnerDraft(next.partner)
    toast(s.namesSaved)
  }

  return (
    <div className="screen">
      {scope === 'month' && <MonthSwitcher month={month} onChange={setMonth} />}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
          <div className="muted">{s.settled}</div>
        ) : (
          byCurrency.map(({ cur, debt }) => (
            <div key={cur} className="row gap center-v">
              <div className="grow">
                {debt === 0 ? (
                  <div className="muted">{s.settled}</div>
                ) : debt > 0 ? (
                  <>
                    <div className="muted small">{s.owesMe(names.partner)}</div>
                    <div className="income" style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      +{formatMoney(debt, cur)}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="muted small">{s.iOwe(names.partner)}</div>
                    <div className="expense" style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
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

      <section className="card">
        <h3>{s.namesTitle}</h3>
        <div className="stack">
          <label className="field">
            <span>{s.meLabel}</span>
            <input value={meDraft} onChange={(e) => setMeDraft(e.target.value)} />
          </label>
          <label className="field">
            <span>{s.partnerLabel}</span>
            <input value={partnerDraft} onChange={(e) => setPartnerDraft(e.target.value)} />
          </label>
          <button className="btn primary" onClick={saveNames}>
            {s.saveNames}
          </button>
        </div>
      </section>
    </div>
  )
}
