import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { db, type Category, type Currency, type Kind, type Transaction } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories, type CategoryNode } from '../lib/categories'
import { CURRENCY_SYMBOLS, formatMoney, formatPlain, hasMathOp, newId, parseAmount, todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { ImportScreen } from './ImportScreen'
import { SwipeRow } from './SwipeRow'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { TransactionRow } from './TransactionRow'
import { TransactionsScreen } from './TransactionsScreen'
import { SWIPE_ICONS, TxDateSheet } from './TxDateSheet'
import { CatIcon, Sheet } from './ui'

export function AddScreen() {
  const toast = useToast()
  const { lang, t } = useI18n()
  const { tree, path, byId: catById } = useCategories()
  const { active: accounts, byId: accById, balances, defaultAccount } = useAccounts()
  const [kind, setKind] = useState<Kind>('expense')
  const [amountStr, setAmountStr] = useState('')
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [accountId, setAccountId] = useState<string>('')
  const [toAccountId, setToAccountId] = useState<string>('')
  const [toAmountStr, setToAmountStr] = useState('')
  const [openGroup, setOpenGroup] = useState<CategoryNode | null>(null)
  const [allCatsOpen, setAllCatsOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [shake, setShake] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [dating, setDating] = useState<Transaction | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const reviewCount = useLiveQuery(() => db.transactions.where('status').equals('review').count(), []) ?? 0

  const selectedAcc = (accountId ? accById.get(accountId) : undefined) ?? defaultAccount
  const activeCurrency = selectedAcc?.currency ?? 'PLN'
  const toAccList = accounts.filter((a) => a.id !== selectedAcc?.id)
  const selectedToAcc = (toAccountId ? accById.get(toAccountId) : undefined) ?? toAccList[0]
  const isCrossCurrency = !!selectedToAcc && selectedToAcc.currency !== activeCurrency

  const amount = parseAmount(amountStr)
  const hasDigit = /\d/.test(amountStr)
  const today = todayISO()
  const recent = useLiveQuery(
    () => db.transactions.orderBy('createdAt').reverse().filter((t) => t.status === 'ok' && t.kind === kind).limit(5).toArray(),
    [kind],
  ) ?? []
  const todayExpenses = useLiveQuery(
    () => db.transactions.where('date').equals(today).filter((t) => t.status === 'ok' && t.kind === 'expense').toArray(),
    [today],
  ) ?? []
  const allOkForKind = useLiveQuery(
    () => db.transactions.filter((t) => t.status === 'ok' && t.kind === kind).toArray(),
    [kind],
  )
  const isToday = date === today

  const suggestedCats = useMemo(() => {
    if (kind === 'transfer') return []
    const now = Date.now()
    const stats = new Map<string, { score: number; lastAt: number }>()
    for (const tx of allOkForKind ?? []) {
      if (!tx.categoryId || !catById.has(tx.categoryId)) continue
      const ageDays = Math.max(0, (now - tx.createdAt) / 86_400_000)
      const weight = ageDays <= 14 ? 2 : ageDays <= 60 ? 1.2 : 0.6
      const prev = stats.get(tx.categoryId)
      if (prev) {
        prev.score += weight
        if (tx.createdAt > prev.lastAt) prev.lastAt = tx.createdAt
      } else {
        stats.set(tx.categoryId, { score: weight, lastAt: tx.createdAt })
      }
    }
    const picked = [...stats.entries()]
      .sort((a, b) => b[1].score - a[1].score || b[1].lastAt - a[1].lastAt)
      .slice(0, 6)
      .map(([id]) => catById.get(id)!)
    if (picked.length < 6) {
      const seen = new Set(picked.map((c) => c.id))
      for (const node of tree(kind)) {
        if (picked.length >= 6) break
        if (!seen.has(node.id)) {
          picked.push(node)
          seen.add(node.id)
        }
      }
    }
    return picked
  }, [allOkForKind, kind, catById, tree])

  const spentTodayByCur = new Map<Currency, number>()
  for (const tx of todayExpenses) {
    const cur = tx.currency ?? 'PLN'
    spentTodayByCur.set(cur, (spentTodayByCur.get(cur) ?? 0) + tx.amount)
  }
  const spentTodayList = [...spentTodayByCur.entries()]

  const pushDigit = (d: string) => setAmountStr((prev) => (prev === '0' ? d : prev + d))
  const pushComma = () =>
    setAmountStr((prev) => {
      const lastSeg = prev.split(/[+−\-×*÷/]/).pop() ?? ''
      if (lastSeg.includes(',') || lastSeg.includes('.')) return prev
      if (prev === '' || /[+−\-×*÷/]$/.test(prev)) return `${prev}0,`
      return `${prev},`
    })
  const pushOp = (op: '+' | '−' | '×' | '÷') =>
    setAmountStr((prev) => {
      if (!prev) return op === '−' ? '−' : ''
      if (/[+−\-×*÷/]$/.test(prev)) {
        if (prev.length === 1 && op !== '−') return prev
        return prev.slice(0, -1) + op
      }
      return prev + op
    })
  const backspace = () => setAmountStr((prev) => prev.slice(0, -1))
  const clearAmount = () => setAmountStr('')
  const evaluateAmount = () => {
    if (amount !== null) setAmountStr(formatPlain(amount).replace(/,00$/, ''))
  }

  const save = async (cat: Category) => {
    if (!amount) {
      setShake(true)
      window.setTimeout(() => setShake(false), 400)
      amountRef.current?.focus()
      toast(t.add.enterAmountFirst)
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
      currency: activeCurrency,
      accountId: selectedAcc?.id,
      account: selectedAcc?.name,
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    }
    await db.transactions.add(tx)
    setAmountStr('')
    setNote('')
    setOpenGroup(null)
    toast(`${formatMoney(amount, activeCurrency)} → ${path(cat.id)}`, { label: t.common.undo, run: () => db.transactions.delete(tx.id) })
  }

  const saveTransfer = async () => {
    if (!amount) {
      setShake(true)
      window.setTimeout(() => setShake(false), 400)
      amountRef.current?.focus()
      toast(t.add.enterAmountFirst)
      return
    }
    if (!selectedAcc || !selectedToAcc || selectedAcc.id === selectedToAcc.id) {
      toast(t.accounts.sameAccountWarn)
      return
    }
    const parsedTo = isCrossCurrency ? parseAmount(toAmountStr) : amount
    if (isCrossCurrency && !parsedTo) {
      toast(t.add.invalidAmount)
      return
    }
    const now = Date.now()
    const tx: Transaction = {
      id: newId(),
      date,
      amount,
      categoryId: '',
      note: note.trim(),
      kind: 'transfer',
      currency: activeCurrency,
      accountId: selectedAcc.id,
      account: selectedAcc.name,
      toAccountId: selectedToAcc.id,
      toAccountName: selectedToAcc.name,
      toAmount: parsedTo ?? amount,
      toCurrency: selectedToAcc.currency,
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    }
    await db.transactions.add(tx)
    setAmountStr('')
    setToAmountStr('')
    setNote('')
    toast(`${t.common.transferSaved}: ${selectedAcc.name} → ${selectedToAcc.name}`, {
      label: t.common.undo,
      run: () => db.transactions.delete(tx.id),
    })
  }

  const onTile = (node: CategoryNode) => (node.children.length > 0 ? setOpenGroup(node) : save(node))

  const recentTitle =
    kind === 'income'
      ? lang === 'uk'
        ? 'Останні доходи'
        : lang === 'pl'
          ? 'Ostatnie przychody'
          : 'Recent income'
      : kind === 'transfer'
        ? lang === 'uk'
          ? 'Останні перекази'
          : lang === 'pl'
            ? 'Ostatnie przelewy'
            : 'Recent transfers'
        : lang === 'uk'
          ? 'Останні витрати'
          : lang === 'pl'
            ? 'Ostatnie wydatki'
            : 'Recent expenses'
  const historyLabel = lang === 'uk' ? 'Історія' : lang === 'pl' ? 'Historia' : 'History'

  if (showHistory) {
    return <TransactionsScreen initialKind={kind} onBack={() => setShowHistory(false)} />
  }

  return (
    <div className="screen add-screen">
      <div className="segmented add-top-segmented">
        <button className={!showImport && kind === 'expense' ? 'active' : ''} onClick={() => { setShowImport(false); setKind('expense') }}>
          {t.common.expense}
        </button>
        <button className={!showImport && kind === 'income' ? 'active' : ''} onClick={() => { setShowImport(false); setKind('income') }}>
          {t.common.income}
        </button>
        {accounts.length > 1 && (
          <button className={!showImport && kind === 'transfer' ? 'active' : ''} onClick={() => { setShowImport(false); setKind('transfer') }}>
            {t.common.transfer}
          </button>
        )}
        <button className={showImport ? 'active' : ''} onClick={() => setShowImport(true)}>
          <span className="seg-label-wrap">
            {lang === 'uk' ? 'Імпорт' : lang === 'pl' ? 'Import' : 'Import'}
            {reviewCount > 0 && <span className="seg-badge">{reviewCount > 99 ? '99+' : reviewCount}</span>}
          </span>
        </button>
      </div>

      {showImport ? (
        <ImportScreen />
      ) : (
        <>

      {accounts.length > 0 && selectedAcc && (
        <div className={`acc-dropdown ${accountsOpen ? 'open' : ''}`}>
          <button
            type="button"
            className="acc-dropdown-trigger"
            onClick={() => accounts.length > 1 && setAccountsOpen((o) => !o)}
          >
            <CatIcon cat={selectedAcc} size={26} />
            <span className="acc-dropdown-name">{selectedAcc.name}</span>
            <span className="acc-dropdown-bal">
              {formatMoney(balances.get(selectedAcc.id) ?? selectedAcc.initialBalance, selectedAcc.currency)}
            </span>
            {accounts.length > 1 && <span className="acc-dropdown-chev">{accountsOpen ? '▴' : '▾'}</span>}
          </button>
          {accountsOpen && (
            <div className="acc-dropdown-list">
              {accounts
                .filter((a) => a.id !== selectedAcc.id)
                .map((a) => {
                  const bal = balances.get(a.id) ?? a.initialBalance
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className="acc-dropdown-item"
                      onClick={() => {
                        setAccountId(a.id)
                        setAccountsOpen(false)
                      }}
                    >
                      <CatIcon cat={a} size={24} />
                      <span className="acc-dropdown-name">{a.name}</span>
                      <span className="acc-dropdown-bal">{formatMoney(bal, a.currency)}</span>
                    </button>
                  )
                })}
            </div>
          )}
        </div>
      )}

      <div className={`keypad-card ${shake ? 'shake' : ''}`}>
        <div className="keypad-display">
          <input
            ref={amountRef}
            className="keypad-input"
            inputMode="none"
            placeholder={t.add.enterAmountPlaceholder}
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            aria-label={t.common.amount}
          />
          {amountStr !== '' && <span className="keypad-cur">{CURRENCY_SYMBOLS[activeCurrency]}</span>}
          {hasMathOp(amountStr) && amount !== null && (
            <button type="button" className="keypad-eq-pill" onClick={evaluateAmount}>
              = {formatMoney(amount, activeCurrency)}
            </button>
          )}
          {amountStr !== '' && (
            <button type="button" className="keypad-clear-pill" onClick={clearAmount} aria-label={t.calc.clear}>
              C
            </button>
          )}
        </div>
        {amountStr !== '' && amount === null && <div className="sum-hint error">{t.add.invalidAmount}</div>}

        <div className="keypad-grid">
          <button type="button" className="keypad-btn op" onClick={() => pushOp('+')}>+</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('1')}>1</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('2')}>2</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('3')}>3</button>

          <button type="button" className="keypad-btn op" onClick={() => pushOp('−')}>−</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('4')}>4</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('5')}>5</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('6')}>6</button>

          <button type="button" className="keypad-btn op" onClick={() => pushOp('×')}>×</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('7')}>7</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('8')}>8</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('9')}>9</button>

          <button type="button" className="keypad-btn op" onClick={() => pushOp('÷')}>÷</button>
          <button type="button" className="keypad-btn" onClick={pushComma}>,</button>
          <button type="button" className="keypad-btn" onClick={() => pushDigit('0')}>0</button>
          <button type="button" className="keypad-btn" onClick={backspace} aria-label={t.calc.backspace}>⌫</button>
        </div>
      </div>

      <div className={`add-reveal ${hasDigit ? 'open' : ''}`}>
        <div className="row gap" style={{ marginBottom: 10 }}>
          <label className={`chip date-chip ${isToday ? '' : 'warn'}`}>
            📅
            <input type="date" value={date} onChange={(e) => setDate(e.target.value || today)} aria-label={t.common.date} />
          </label>
          {!isToday && (
            <button className="chip" onClick={() => setDate(today)}>
              {t.common.today}
            </button>
          )}
          <input className="note-input grow" placeholder={t.add.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {kind === 'transfer' ? (
          <section className="card transfer-card">
            <label className="field">
              <span>{t.common.toAccount}</span>
              <select value={selectedToAcc?.id ?? ''} onChange={(e) => setToAccountId(e.target.value)}>
                {toAccList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.icon} {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </label>
            {isCrossCurrency && (
              <label className="field">
                <span>
                  {t.common.receivedAmount} ({selectedToAcc?.currency})
                </span>
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={toAmountStr}
                  onChange={(e) => setToAmountStr(e.target.value)}
                />
              </label>
            )}
            <button className="btn primary" onClick={saveTransfer}>
              {t.common.saveTransfer}
            </button>
          </section>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {suggestedCats.length > 0 && (
              <div className="quick-cats-grid">
                {suggestedCats.map((cat) => (
                  <button key={cat.id} type="button" className="quick-cat-pill" onClick={() => save(cat)}>
                    <span className="quick-cat-icon">{cat.icon}</span>
                    <span className="quick-cat-name">{cat.name}</span>
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="btn all-cats-btn" onClick={() => setAllCatsOpen(true)}>
              <span>⋮⋮⋮</span>
              <span>{lang === 'uk' ? 'Усі категорії' : lang === 'pl' ? 'Wszystkie kategorie' : 'All categories'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="spent-today">
        {t.add.spentToday}:{' '}
        {spentTodayList.length === 0
          ? '0'
          : spentTodayList.map(([cur, amt], i) => (
              <span key={cur}>
                {i > 0 ? ' · ' : ''}
                {formatMoney(amt, cur)}
              </span>
            ))}
      </div>

      <section className="card">
        <h3>{recentTitle}</h3>
        {recent.map((tx) => (
          <SwipeRow
            key={tx.id}
            className="swipe-tx-wrap"
            actions={[
              {
                key: 'edit',
                label: t.common.edit,
                icon: SWIPE_ICONS.edit,
                tone: 'edit',
                onClick: () => setEditing(tx),
              },
              {
                key: 'date',
                label: t.common.date,
                icon: SWIPE_ICONS.date,
                tone: 'date',
                onClick: () => setDating(tx),
              },
              {
                key: 'delete',
                label: t.common.delete,
                icon: SWIPE_ICONS.delete,
                tone: 'delete',
                onClick: async () => {
                  await db.transactions.delete(tx.id)
                  toast(t.tx.deleted, { label: t.common.undo, run: () => db.transactions.add(tx) })
                },
              },
            ]}
          >
            <TransactionRow tx={tx} showDate onClick={() => setEditing(tx)} />
          </SwipeRow>
        ))}
        <button
          type="button"
          className="btn"
          style={{ width: '100%', marginTop: recent.length > 0 ? 10 : 0 }}
          onClick={() => setShowHistory(true)}
        >
          {historyLabel} ›
        </button>
      </section>

      {allCatsOpen && kind !== 'transfer' && (
        <Sheet
          title={lang === 'uk' ? 'Усі категорії' : lang === 'pl' ? 'Wszystkie kategorie' : 'All categories'}
          onClose={() => setAllCatsOpen(false)}
        >
          {amount !== null && <p className="hint center">{t.add.chooseSubcat(formatMoney(amount, activeCurrency))}</p>}
          <div className="cat-grid">
            {tree(kind).map((node) => (
              <button
                key={node.id}
                className="cat-tile"
                onClick={() => {
                  setAllCatsOpen(false)
                  onTile(node)
                }}
              >
                <span className="cat-tile-icon">
                  <CatIcon cat={node} size={52} />
                  {node.children.length > 0 && <span className="folder-badge">{node.children.length}</span>}
                </span>
                <span className="cat-name">{node.name}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {openGroup && (
        <Sheet title={`${openGroup.icon} ${openGroup.name}`} onClose={() => setOpenGroup(null)}>
          {amount !== null && <p className="hint center">{t.add.chooseSubcat(formatMoney(amount, activeCurrency))}</p>}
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
      {dating && <TxDateSheet tx={dating} onClose={() => setDating(null)} />}
        </>
      )}
    </div>
  )
}
