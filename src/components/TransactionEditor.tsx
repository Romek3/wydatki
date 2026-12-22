import { useState } from 'react'
import { db, type Kind, type Transaction } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories } from '../lib/categories'
import { formatPlain, parseAmount } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { getSharedNames, sharedStrings, SPLIT_MODES, splitLabel, type Payer, type SplitMode } from '../lib/shared'
import { CalcIcon, CalculatorSheet } from './CalculatorSheet'
import { useToast } from './Toast'
import { Sheet } from './ui'

export function CategorySelect({ kind, value, onChange, exclude }: { kind: Kind; value: string; onChange: (id: string) => void; exclude?: string }) {
  const { t } = useI18n()
  const { tree } = useCategories()
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        {t.common.chooseCategory}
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
  const { lang, t } = useI18n()
  const names = getSharedNames(lang)
  const sh = sharedStrings(lang)
  const { list: accounts, byId: accById } = useAccounts()
  const [amountStr, setAmountStr] = useState(formatPlain(tx.amount))
  const [date, setDate] = useState(tx.date)
  const [categoryId, setCategoryId] = useState(tx.categoryId)
  const [accountId, setAccountId] = useState(tx.accountId ?? '')
  const [toAccountId, setToAccountId] = useState(tx.toAccountId ?? '')
  const [toAmountStr, setToAmountStr] = useState(formatPlain(tx.toAmount ?? tx.amount))
  const [note, setNote] = useState(tx.note)
  const [paidBy, setPaidBy] = useState<Payer>(tx.paidBy ?? 'me')
  const [split, setSplit] = useState<SplitMode>(tx.split ?? 'personal')
  const [calcOpen, setCalcOpen] = useState(false)
  const amount = parseAmount(amountStr)
  const activeCurrency = (accountId ? accById.get(accountId)?.currency : undefined) ?? tx.currency ?? 'PLN'
  const toAcc = toAccountId ? accById.get(toAccountId) : undefined
  const isTransfer = tx.kind === 'transfer'
  const isCross = isTransfer && !!toAcc && toAcc.currency !== activeCurrency
  const toAmt = isCross ? parseAmount(toAmountStr) : amount
  const valid = amount !== null && !!date && (isTransfer ? (!isCross || toAmt !== null) : !!categoryId)

  const save = async () => {
    if (!valid || amount === null) return
    const acc = accountId ? accById.get(accountId) : undefined
    await db.transactions.update(tx.id, {
      amount,
      date,
      categoryId: isTransfer ? '' : categoryId,
      accountId: acc?.id ?? tx.accountId,
      account: acc?.name ?? tx.account,
      currency: acc?.currency ?? tx.currency ?? 'PLN',
      toAccountId: isTransfer ? (toAcc?.id ?? tx.toAccountId) : tx.toAccountId,
      toAccountName: isTransfer ? (toAcc?.name ?? tx.toAccountName) : tx.toAccountName,
      toAmount: isTransfer ? (toAmt ?? amount) : tx.toAmount,
      toCurrency: isTransfer ? (toAcc?.currency ?? tx.toCurrency) : tx.toCurrency,
      note: note.trim(),
      paidBy,
      split: tx.kind === 'expense' ? split : tx.split,
      status: 'ok',
      updatedAt: Date.now(),
    })
    toast(t.tx.saved)
    onClose()
  }

  const remove = async () => {
    await db.transactions.delete(tx.id)
    toast(t.tx.deleted, { label: t.common.undo, run: () => db.transactions.add(tx) })
    onClose()
  }

  return (
    <Sheet title={tx.kind === 'income' ? t.tx.editIncome : isTransfer ? t.common.transfer : t.tx.editExpense} onClose={onClose}>
      <label className="field">
        <span>{t.common.amount} ({activeCurrency})</span>
        <div className="row gap center-v">
          <input inputMode="decimal" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} className={amount === null ? 'invalid' : ''} />
          <button type="button" className="icon-btn calc-trigger" onClick={() => setCalcOpen(true)} aria-label={t.calc.openAria}>
            <CalcIcon />
          </button>
        </div>
      </label>
      <label className="field">
        <span>{t.common.date}</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {accounts.length > 0 && (
        <label className="field">
          <span>{isTransfer ? t.common.fromAccount : t.common.account}</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.icon} {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </label>
      )}
      {isTransfer ? (
        <>
          <label className="field">
            <span>{t.common.toAccount}</span>
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              <option value="">{tx.toAccountName ?? '—'}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.icon} {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </label>
          {isCross && (
            <label className="field">
              <span>{t.common.receivedAmount} ({toAcc?.currency})</span>
              <input inputMode="decimal" value={toAmountStr} onChange={(e) => setToAmountStr(e.target.value)} />
            </label>
          )}
        </>
      ) : (
        <label className="field">
          <span>{t.common.category}</span>
          <CategorySelect kind={tx.kind} value={categoryId} onChange={setCategoryId} />
        </label>
      )}
      <label className="field">
        <span>{sh.paidBy}</span>
        <div className="segmented">
          {(['me', 'partner'] as Payer[]).map((p) => (
            <button key={p} type="button" className={paidBy === p ? 'active' : ''} onClick={() => setPaidBy(p)}>
              {names[p]}
            </button>
          ))}
        </div>
      </label>
      {tx.kind === 'expense' && (
        <label className="field">
          <span>{sh.split}</span>
          <div className="segmented" style={{ fontSize: 12 }}>
            {SPLIT_MODES.map((m) => (
              <button key={m} type="button" className={split === m ? 'active' : ''} onClick={() => setSplit(m)}>
                {splitLabel(m, lang)}
              </button>
            ))}
          </div>
        </label>
      )}
      <label className="field">
        <span>{t.tx.noteLabel}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.tx.notePlaceholder} />
      </label>
      <div className="row gap">
        <button className="btn danger" onClick={remove}>
          {t.common.delete}
        </button>
        <button className="btn primary grow" onClick={save} disabled={!valid}>
          {t.common.save}
        </button>
      </div>
      {calcOpen && <CalculatorSheet value={amountStr} currency={activeCurrency} onApply={setAmountStr} onClose={() => setCalcOpen(false)} />}
    </Sheet>
  )
}
