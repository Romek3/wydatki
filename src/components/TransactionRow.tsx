import type { Transaction } from '../db'
import { useCategories } from '../lib/categories'
import { formatPLN } from '../lib/format'
import { CatIcon } from './ui'

export function TransactionRow({ tx, onClick, showDate }: { tx: Transaction; onClick: () => void; showDate?: boolean }) {
  const { byId, path } = useCategories()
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
        {formatPLN(tx.amount)}
      </span>
    </button>
  )
}
