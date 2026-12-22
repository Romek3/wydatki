import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { CURRENCIES, db, type Currency, type Recurring, type RecurringFrequency } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories } from '../lib/categories'
import { formatMoney, formatPlain, newId, parseAmount, todayISO } from '../lib/format'
import { useI18n, type Lang } from '../lib/i18n'
import { useToast } from './Toast'
import { CategorySelect } from './TransactionEditor'
import { Sheet } from './ui'

const T: Record<Lang, Record<string, string>> = {
  pl: {
    title: 'Płatności cykliczne',
    newBtn: '+ Nowa płatność cykliczna',
    newTitle: 'Nowa płatność cykliczna',
    editTitle: 'Edytuj płatność cykliczną',
    empty: 'Brak zapisanych płatności cyklicznych.',
    name: 'Nazwa',
    namePh: 'np. Czynsz, Netflix, siłownia',
    amount: 'Kwota',
    currency: 'Waluta',
    account: 'Konto',
    category: 'Kategoria',
    frequency: 'Częstotliwość',
    everyDays: 'Co ile dni',
    nextDate: 'Następna data',
    mode: 'Tryb dodawania',
    modeAuto: 'Automatycznie',
    modeReview: 'Do sprawdzenia',
    active: 'Aktywna',
    saved: 'Zapisano płatność cykliczną',
    deleted: 'Usunięto płatność cykliczną',
    deleteConfirm: 'Usunąć tę płatność cykliczną?',
    daily: 'Codziennie',
    weekly: 'Co tydzień',
    monthly: 'Co miesiąc',
    yearly: 'Co rok',
    custom_days: 'Co N dni',
  },
  uk: {
    title: 'Автоплатежі',
    newBtn: '+ Новий автоплатіж',
    newTitle: 'Новий автоплатіж',
    editTitle: 'Редагувати автоплатіж',
    empty: 'Немає збережених автоплатежів.',
    name: 'Назва',
    namePh: 'напр. Оренда, Netflix, спортзал',
    amount: 'Сума',
    currency: 'Валюта',
    account: 'Рахунок',
    category: 'Категорія',
    frequency: 'Частота',
    everyDays: 'Кожні N днів',
    nextDate: 'Наступна дата',
    mode: 'Режим додавання',
    modeAuto: 'Автоматично',
    modeReview: 'На перевірку',
    active: 'Активний',
    saved: 'Автоплатіж збережено',
    deleted: 'Автоплатіж видалено',
    deleteConfirm: 'Видалити цей автоплатіж?',
    daily: 'Щодня',
    weekly: 'Щотижня',
    monthly: 'Щомісяця',
    yearly: 'Щороку',
    custom_days: 'Кожні N днів',
  },
  en: {
    title: 'Recurring payments',
    newBtn: '+ New recurring payment',
    newTitle: 'New recurring payment',
    editTitle: 'Edit recurring payment',
    empty: 'No recurring payments yet.',
    name: 'Name',
    namePh: 'e.g. Rent, Netflix, gym',
    amount: 'Amount',
    currency: 'Currency',
    account: 'Account',
    category: 'Category',
    frequency: 'Frequency',
    everyDays: 'Every N days',
    nextDate: 'Next date',
    mode: 'Creation mode',
    modeAuto: 'Automatic',
    modeReview: 'Review queue',
    active: 'Active',
    saved: 'Recurring payment saved',
    deleted: 'Recurring payment deleted',
    deleteConfirm: 'Delete this recurring payment?',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    yearly: 'Yearly',
    custom_days: 'Every N days',
  },
}

const FREQS: RecurringFrequency[] = ['daily', 'weekly', 'monthly', 'yearly', 'custom_days']

type Draft = Omit<Recurring, 'id' | 'createdAt'> & { id?: string; createdAt?: number }

function RecurringEditor({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const toast = useToast()
  const { lang, t } = useI18n()
  const s = T[lang]
  const { active: accounts } = useAccounts()
  const [d, setD] = useState<Draft>(draft)
  const [amtStr, setAmtStr] = useState(draft.amount > 0 ? formatPlain(draft.amount).replace(/,00$/, '') : '')
  const isNew = !draft.id

  const save = async () => {
    const name = d.name.trim()
    const amt = parseAmount(amtStr)
    if (!name || !amt) return
    await db.recurring.put({
      ...d,
      id: d.id ?? newId(),
      name,
      amount: amt,
      intervalDays: d.frequency === 'custom_days' ? Math.max(1, d.intervalDays ?? 30) : undefined,
      createdAt: d.createdAt ?? Date.now(),
    })
    toast(s.saved)
    onClose()
  }

  const remove = async () => {
    if (!draft.id || !window.confirm(s.deleteConfirm)) return
    await db.recurring.delete(draft.id)
    toast(s.deleted)
    onClose()
  }

  return (
    <Sheet title={isNew ? s.newTitle : s.editTitle} onClose={onClose}>
      <div className="segmented" style={{ marginBottom: 12 }}>
        <button type="button" className={d.kind === 'expense' ? 'active' : ''} onClick={() => setD({ ...d, kind: 'expense', categoryId: '' })}>
          {t.common.expense}
        </button>
        <button type="button" className={d.kind === 'income' ? 'active' : ''} onClick={() => setD({ ...d, kind: 'income', categoryId: '' })}>
          {t.common.income}
        </button>
      </div>

      <label className="field">
        <span>{s.name}</span>
        <input value={d.name} placeholder={s.namePh} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus={isNew} />
      </label>

      <div className="row gap">
        <label className="field grow">
          <span>{s.amount}</span>
          <input inputMode="decimal" value={amtStr} placeholder="0,00" onChange={(e) => setAmtStr(e.target.value)} />
        </label>
        <label className="field" style={{ width: 96 }}>
          <span>{s.currency}</span>
          <select value={d.currency} onChange={(e) => setD({ ...d, currency: e.target.value as Currency })}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="field">
        <span>{s.category}</span>
        <CategorySelect kind={d.kind} value={d.categoryId} onChange={(categoryId) => setD({ ...d, categoryId })} />
      </label>

      {accounts.length > 0 && (
        <label className="field">
          <span>{s.account}</span>
          <select value={d.accountId ?? ''} onChange={(e) => setD({ ...d, accountId: e.target.value || undefined })}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="row gap">
        <label className="field grow">
          <span>{s.frequency}</span>
          <select value={d.frequency} onChange={(e) => setD({ ...d, frequency: e.target.value as RecurringFrequency })}>
            {FREQS.map((f) => (
              <option key={f} value={f}>
                {s[f]}
              </option>
            ))}
          </select>
        </label>
        {d.frequency === 'custom_days' && (
          <label className="field" style={{ width: 100 }}>
            <span>{s.everyDays}</span>
            <input
              type="number"
              min={1}
              value={d.intervalDays ?? 30}
              onChange={(e) => setD({ ...d, intervalDays: Math.max(1, Number(e.target.value) || 1) })}
            />
          </label>
        )}
      </div>

      <label className="field">
        <span>{s.nextDate}</span>
        <input type="date" value={d.nextDate} onChange={(e) => setD({ ...d, nextDate: e.target.value })} />
      </label>

      <label className="field">
        <span>{s.mode}</span>
        <div className="segmented">
          <button type="button" className={d.mode === 'auto' ? 'active' : ''} onClick={() => setD({ ...d, mode: 'auto' })}>
            {s.modeAuto}
          </button>
          <button type="button" className={d.mode === 'review' ? 'active' : ''} onClick={() => setD({ ...d, mode: 'review' })}>
            {s.modeReview}
          </button>
        </div>
      </label>

      {!isNew && (
        <label className="row gap center-v" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} style={{ width: 'auto' }} />
          <span>{s.active}</span>
        </label>
      )}

      <div className="row gap">
        {!isNew && (
          <button className="btn danger" onClick={remove}>
            {t.common.delete}
          </button>
        )}
        <button className="btn primary grow" onClick={save} disabled={!d.name.trim() || !parseAmount(amtStr)}>
          {t.common.save}
        </button>
      </div>
    </Sheet>
  )
}

export function RecurringManager() {
  const { lang } = useI18n()
  const s = T[lang]
  const { path } = useCategories()
  const { defaultAccount } = useAccounts()
  const list = useLiveQuery(() => db.recurring.orderBy('nextDate').toArray(), []) ?? []
  const [editing, setEditing] = useState<Draft | null>(null)

  return (
    <section className="card">
      <h3>{s.title}</h3>
      {list.length === 0 && <p className="hint">{s.empty}</p>}
      <div className="stack" style={{ gap: 6, marginBottom: 10 }}>
        {list.map((r) => (
          <button key={r.id} className={`cat-row cat-row-main ${!r.active ? 'dim' : ''}`} onClick={() => setEditing(r)}>
            <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{r.name}</div>
              <div className="muted small">
                {s[r.frequency]} · {r.nextDate} · {r.mode === 'auto' ? s.modeAuto : s.modeReview}
                {r.categoryId ? ` · ${path(r.categoryId)}` : ''}
              </div>
            </div>
            <span className={r.kind === 'income' ? 'income' : 'expense'} style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {r.kind === 'income' ? '+' : '−'}
              {formatMoney(r.amount, r.currency)}
            </span>
          </button>
        ))}
      </div>
      <button
        className="btn"
        onClick={() =>
          setEditing({
            name: '',
            kind: 'expense',
            amount: 0,
            currency: defaultAccount?.currency ?? 'PLN',
            categoryId: '',
            accountId: defaultAccount?.id,
            frequency: 'monthly',
            nextDate: todayISO(),
            mode: 'auto',
            active: true,
          })
        }
      >
        {s.newBtn}
      </button>
      {editing && <RecurringEditor draft={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}
