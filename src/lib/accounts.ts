import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db, type Account, type Transaction } from '../db'

export function computeBalances(accounts: Account[], txs: Transaction[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const a of accounts) {
    map.set(a.id, a.initialBalance)
  }
  const defaultPlnId = accounts.find((a) => a.currency === 'PLN' && !a.archived)?.id ?? accounts[0]?.id

  for (const tx of txs) {
    if (tx.status !== 'ok') continue
    const accId = tx.accountId ?? ((tx.currency ?? 'PLN') === 'PLN' ? defaultPlnId : undefined)
    if (tx.kind === 'expense') {
      if (accId && map.has(accId)) map.set(accId, (map.get(accId) ?? 0) - tx.amount)
    } else if (tx.kind === 'income') {
      if (accId && map.has(accId)) map.set(accId, (map.get(accId) ?? 0) + tx.amount)
    } else if (tx.kind === 'transfer') {
      if (accId && map.has(accId)) map.set(accId, (map.get(accId) ?? 0) - tx.amount)
      if (tx.toAccountId && map.has(tx.toAccountId)) {
        map.set(tx.toAccountId, (map.get(tx.toAccountId) ?? 0) + (tx.toAmount ?? tx.amount))
      }
    }
  }
  return map
}

export function useAccounts() {
  const accounts = useLiveQuery(() => db.accounts.orderBy('order').toArray(), [])
  const okTxs = useLiveQuery(() => db.transactions.where('status').equals('ok').toArray(), [])

  return useMemo(() => {
    const list = accounts ?? []
    const active = list.filter((a) => !a.archived)
    const byId = new Map(list.map((a) => [a.id, a]))
    const balances = computeBalances(list, okTxs ?? [])
    const defaultAccount = active.find((a) => a.currency === 'PLN') ?? active[0] ?? list[0]
    return {
      loaded: accounts !== undefined,
      list,
      active,
      byId,
      balances,
      defaultAccount,
    }
  }, [accounts, okTxs])
}
