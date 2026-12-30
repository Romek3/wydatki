import { useState } from 'react'
import { db, type Transaction } from '../db'
import { todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { useToast } from './Toast'
import { Sheet } from './ui'

function shiftISO(base: string, days: number): string {
  const [y, m, d] = base.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + days)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export function TxDateSheet({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const toast = useToast()
  const { lang, t } = useI18n()
  const [date, setDate] = useState(tx.date)
  const today = todayISO()
  const yesterday = shiftISO(today, -1)

  const title =
    lang === 'uk' ? 'Змінити дату' : lang === 'pl' ? 'Zmień datę' : 'Change date'
  const yesterdayLabel =
    lang === 'uk' ? 'Вчора' : lang === 'pl' ? 'Wczoraj' : 'Yesterday'
  const savedLabel =
    lang === 'uk' ? 'Дату оновлено' : lang === 'pl' ? 'Datę zaktualizowano' : 'Date updated'
  const cancelLabel =
    lang === 'uk' ? 'Скасувати' : lang === 'pl' ? 'Anuluj' : 'Cancel'

  const applyDate = async (nextDate: string) => {
    if (!nextDate || nextDate === tx.date) {
      onClose()
      return
    }
    const prevDate = tx.date
    await db.transactions.update(tx.id, { date: nextDate, updatedAt: Date.now() })
    toast(savedLabel, {
      label: t.common.undo,
      run: () => db.transactions.update(tx.id, { date: prevDate, updatedAt: Date.now() }),
    })
    onClose()
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="row gap" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`btn grow ${date === today ? 'primary' : ''}`}
          onClick={() => setDate(today)}
        >
          {t.common.today}
        </button>
        <button
          type="button"
          className={`btn grow ${date === yesterday ? 'primary' : ''}`}
          onClick={() => setDate(yesterday)}
        >
          {yesterdayLabel}
        </button>
      </div>
      <label className="field">
        <span>{t.common.date}</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value || today)} />
      </label>
      <div className="row gap">
        <button type="button" className="btn grow" onClick={onClose}>
          {cancelLabel}
        </button>
        <button type="button" className="btn primary grow" onClick={() => void applyDate(date)}>
          {t.common.save}
        </button>
      </div>
    </Sheet>
  )
}

export const SWIPE_ICONS = {
  edit: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  ),
  date: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  ),
  delete: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
    </svg>
  ),
}
