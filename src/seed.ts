import type { Account, Category, Kind, Rule } from './db'

type Def = [id: string, name: string, icon: string, color: string, children?: [string, string, string, string][]]

const EXPENSES: Def[] = [
  ['zakupy', 'Zakupy', '🛒', '#4caf50'],
  ['mieszkanie', 'Mieszkanie', '🏠', '#3f6fd1'],
  ['transport', 'Transport', '🚗', '#e08a2e'],
  ['zdrowie', 'Zdrowie', '💊', '#2b9cc4'],
  ['rozrywka', 'Rozrywka', '🎬', '#9b4dca'],
  ['inne', 'Inne', '⭐', '#b5b82e'],
]

const INCOME: Def[] = [
  ['wynagrodzenie', 'Wynagrodzenie', '💼', '#4caf50'],
  ['przychody-inne', 'Inne przychody', '💰', '#b5b82e'],
]

function expand(defs: Def[], kind: Kind): Category[] {
  const out: Category[] = []
  defs.forEach(([id, name, icon, color, children], i) => {
    out.push({ id, name, icon, color, kind, parentId: null, order: i })
    children?.forEach(([cid, cname, cicon, ccolor], j) => {
      out.push({ id: cid, name: cname, icon: cicon, color: ccolor, kind, parentId: id, order: j })
    })
  })
  return out
}

export const DEFAULT_CATEGORIES: Category[] = [...expand(EXPENSES, 'expense'), ...expand(INCOME, 'income')]

type RuleDef = [id: string, pattern: string, categoryId: string, action?: 'categorize' | 'ignore']

const RULE_DEFS: RuleDef[] = [
  ['r-ign-own', 'przelew własny', '', 'ignore'],
  ['r-ign-tr', 'trade republic', '', 'ignore'],
  ['r-ign-applepay', 'apple pay top up', '', 'ignore'],
  ['r-ign-outgoing', 'outgoing transfer for', '', 'ignore'],
  ['r-ign-savings', 'savings plan execution', '', 'ignore'],

  ['r-wynagrodzenie', 'wynagrodzenie', 'wynagrodzenie'],
  ['r-saveback', 'saveback', 'przychody-inne'],
  ['r-interest', 'interest payment', 'przychody-inne'],
]

export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'acc-pln', name: 'Złoty', currency: 'PLN', icon: '💳', color: '#4b8df8', initialBalance: 0, order: 0 },
]

export const DEFAULT_RULES: Rule[] = RULE_DEFS.map(([id, pattern, categoryId, action]) => ({
  id,
  pattern,
  categoryId,
  action: action ?? 'categorize',
  createdAt: 0,
}))
