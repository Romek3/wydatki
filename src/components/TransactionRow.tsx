import type { Transaction } from '../db'
import { useAccounts } from '../lib/accounts'
import { useCategories } from '../lib/categories'
import { formatMoney } from '../lib/format'
import { CatIcon } from './ui'

export function TransactionRow({ tx, onClick, showDate }: { tx: Transaction; onClick: () => void; showDate?: boolean }) {
  const { byId, path } = useCategories()
  const { byId: accById } = useAccounts()
  const cur = tx.currency ?? 'PLN'

  if (tx.kind === 'transfer') {
    const fromName = (tx.accountId && accById.get(tx.accountId)?.name) ?? tx.account ?? '?'
    const toName = (tx.toAccountId && accById.get(tx.toAccountId)?.name) ?? tx.toAccountName ?? '?'
    const toCur = tx.toCurrency ?? (tx.toAccountId ? accById.get(tx.toAccountId)?.currency : undefined) ?? cur
    const toAmt = tx.toAmount ?? tx.amount
    return (
      <button className="tx-row" onClick={onClick}>
        <CatIcon cat={{ icon: '⇄', color: '#4b8df8' }} size={36} />
        <span className="tx-main">
          <span className="tx-cat">
            {fromName} → {toName}
          </span>
          {(tx.note || showDate) && (
            <span className="tx-note">
              {showDate ? tx.date.split('-').reverse().join('.') : ''}
              {showDate && tx.note ? ' · ' : ''}
              {tx.note}
            </span>
          )}
        </span>
        <span className="tx-amount">
          −{formatMoney(tx.amount, cur)}
          {(toCur !== cur || toAmt !== tx.amount) && <span className="muted small"> → +{formatMoney(toAmt, toCur)}</span>}
        </span>
      </button>
    )
  }

  const cat = byId.get(tx.categoryId)
  return (
    <button className="tx-row" onClick={onClick}>
      <CatIcon cat={cat} size={36} />
      <span className="tx-main">
        <span className="tx-cat">{path(tx.categoryId)}</span>
        {(tx.note || showDate) && (
          <span className="tx-note">
            {showDate ? tx.date.split('-').reverse().join('.') : ''}
            {showDate && tx.note ? ' · ' : ''}
            {tx.note}
          </span>
        )}
      </span>
      <span className={`tx-amount ${tx.kind}`}>
        {tx.kind === 'income' ? '+' : '−'}
        {formatMoney(tx.amount, cur)}
      </span>
    </button>
  )
}
