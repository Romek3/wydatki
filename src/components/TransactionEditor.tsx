import { useState } from 'react'
import { db, type Kind, type Transaction } from '../db'
import { useCategories } from '../lib/categories'
import { formatPlain, parseAmount } from '../lib/format'
import { useToast } from './Toast'
import { Sheet } from './ui'

export function CategorySelect({ kind, value, onChange, exclude }: { kind: Kind; value: string; onChange: (id: string) => void; exclude?: string }) {
  const { tree } = useCategories()
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        Wybierz kategorię…
      </option>
      {tree(kind).map((g) =>
        g.children.length > 0 ? (
          <optgroup key={g.id} label={`${g.icon} ${g.name}`}>
            {g.children
              .filter((c) => c.id !== exclude)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </optgroup>
        ) : g.id === exclude ? null : (
          <option key={g.id} value={g.id}>
            {g.icon} {g.name}
          </option>
        ),
      )}
    </select>
  )
}

export function TransactionEditor({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const toast = useToast()
  const [amountStr, setAmountStr] = useState(formatPlain(tx.amount))
  const [date, setDate] = useState(tx.date)
  const [categoryId, setCategoryId] = useState(tx.categoryId)
  const [note, setNote] = useState(tx.note)
  const amount = parseAmount(amountStr)
  const valid = amount !== null && !!categoryId && !!date

  const save = async () => {
    if (!valid) return
    await db.transactions.update(tx.id, { amount, date, categoryId, note: note.trim(), status: 'ok', updatedAt: Date.now() })
    toast('Zapisano zmiany')
    onClose()
  }

  const remove = async () => {
    await db.transactions.delete(tx.id)
    toast('Usunięto transakcję', { label: 'Cofnij', run: () => db.transactions.add(tx) })
    onClose()
  }

  return (
    <Sheet title={tx.kind === 'income' ? 'Edytuj przychód' : 'Edytuj wydatek'} onClose={onClose}>
      <label className="field">
        <span>Kwota (zł)</span>
        <input inputMode="decimal" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} className={amount === null ? 'invalid' : ''} />
      </label>
      <label className="field">
        <span>Data</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="field">
        <span>Kategoria</span>
        <CategorySelect kind={tx.kind} value={categoryId} onChange={setCategoryId} />
      </label>
      <label className="field">
        <span>Komentarz / notatka</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="np. Biedronka, prezent dla mamy" />
      </label>
      <div className="row gap">
        <button className="btn danger" onClick={remove}>
          Usuń
        </button>
        <button className="btn primary grow" onClick={save} disabled={!valid}>
          Zapisz
        </button>
      </div>
    </Sheet>
  )
}
