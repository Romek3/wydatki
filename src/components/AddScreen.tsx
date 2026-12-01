import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { db, type Category, type Kind, type Transaction } from '../db'
import { useCategories, type CategoryNode } from '../lib/categories'
import { formatPLN, newId, parseAmount, todayISO } from '../lib/format'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { CatIcon, Sheet } from './ui'

export function AddScreen() {
  const toast = useToast()
  const { tree, path } = useCategories()
  const [kind, setKind] = useState<Kind>('expense')
  const [amountStr, setAmountStr] = useState('')
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [openGroup, setOpenGroup] = useState<CategoryNode | null>(null)
  const [shake, setShake] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const amountRef = useRef<HTMLInputElement>(null)

  const amount = parseAmount(amountStr)
  const recent = useLiveQuery(
    () => db.transactions.orderBy('createdAt').reverse().filter((t) => t.status === 'ok').limit(5).toArray(),
    [],
  ) ?? []
  const isToday = date === todayISO()

  const save = async (cat: Category) => {
    if (!amount) {
      setShake(true)
      window.setTimeout(() => setShake(false), 400)
      amountRef.current?.focus()
      toast('Najpierw wpisz kwotę')
      return
    }
    const now = Date.now()
    const tx: Transaction = {
      id: newId(),
      date,
      amount,
      categoryId: cat.id,
      note: note.trim(),
      kind,
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    }
    await db.transactions.add(tx)
    setAmountStr('')
    setNote('')
    setOpenGroup(null)
    toast(`${formatPLN(amount)} → ${path(cat.id)}`, { label: 'Cofnij', run: () => db.transactions.delete(tx.id) })
  }

  const onTile = (node: CategoryNode) => (node.children.length > 0 ? setOpenGroup(node) : save(node))

  return (
    <div className="screen add-screen">
      <div className="segmented">
        <button className={kind === 'expense' ? 'active' : ''} onClick={() => setKind('expense')}>
          Wydatek
        </button>
        <button className={kind === 'income' ? 'active' : ''} onClick={() => setKind('income')}>
          Przychód
        </button>
      </div>

      <div className={`amount-box ${shake ? 'shake' : ''}`}>
        <input
          ref={amountRef}
          className="amount-input"
          inputMode="decimal"
          placeholder="0,00"
          value={amountStr}
          style={{ width: `${Math.max(4, amountStr.length) + 0.5}ch` }}
          onChange={(e) => setAmountStr(e.target.value)}
          aria-label="Kwota"
        />
        <span className="currency">zł</span>
      </div>
      {amountStr.includes('+') && amount !== null && <div className="sum-hint">= {formatPLN(amount)}</div>}
      {amountStr !== '' && amount === null && <div className="sum-hint error">Niepoprawna kwota</div>}

      <div className="row gap">
        <label className={`chip date-chip ${isToday ? '' : 'warn'}`}>
          📅
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} aria-label="Data" />
        </label>
        {!isToday && (
          <button className="chip" onClick={() => setDate(todayISO())}>
            Dziś
          </button>
        )}
        <input className="note-input grow" placeholder="Komentarz (opcjonalnie)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <p className="hint">Wpisz kwotę i stuknij kategorię. Transakcja zapisze się od razu.</p>

      <div className="cat-grid">
        {tree(kind).map((node) => (
          <button key={node.id} className="cat-tile" onClick={() => onTile(node)}>
            <span className="cat-tile-icon">
              <CatIcon cat={node} size={52} />
              {node.children.length > 0 && <span className="folder-badge">{node.children.length}</span>}
            </span>
            <span className="cat-name">{node.name}</span>
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <section className="card">
          <h3>Ostatnio dodane</h3>
          {recent.map((tx) => (
            <TransactionRow key={tx.id} tx={tx} showDate onClick={() => setEditing(tx)} />
          ))}
        </section>
      )}

      {openGroup && (
        <Sheet title={`${openGroup.icon} ${openGroup.name}`} onClose={() => setOpenGroup(null)}>
          {amount !== null && <p className="hint center">{formatPLN(amount)}: wybierz podkategorię</p>}
          <div className="cat-grid">
            {openGroup.children.map((c) => (
              <button key={c.id} className="cat-tile" onClick={() => save(c)}>
                <CatIcon cat={c} size={52} />
                <span className="cat-name">{c.name}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {editing && <TransactionEditor tx={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
