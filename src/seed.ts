import type { Account, Category, Kind, Rule } from './db'

const GROUP = '#c2397f'

type Def = [id: string, name: string, icon: string, color: string, children?: [string, string, string, string][]]

const EXPENSES: Def[] = [
  ['zakupy', 'Zakupy', '🛒', GROUP, [
    ['zakupy-produkty', 'Produkty/chemia', '🥛', '#4caf50'],
    ['zakupy-zabka', 'Żabka', '🐸', '#2e9d4f'],
  ]],
  ['media', 'Media', '📺', GROUP, [
    ['media-doladowania', 'Doładowania', '📱', '#c2397f'],
    ['media-internet', 'Internet', '🌐', '#4caf50'],
    ['media-appleone', 'AppleOne', '🍎', '#4caf50'],
    ['media-youtube', 'YouTube Premium', '▶️', '#d04050'],
    ['media-amazon', 'Amazon Prime', '📦', '#3f6fd1'],
    ['media-netflix', 'Netflix', '🎬', '#d04050'],
    ['media-inne', 'Inne (media)', '💿', '#3f6fd1'],
  ]],
  ['odziez', 'Odzież', '🧥', '#2b9cc4'],
  ['inne', 'Inne', '⭐', '#b5b82e'],
  ['mieszkanie', 'Mieszkanie', '🏠', GROUP, [
    ['mieszkanie-inne', 'Inne domowe', '🏡', '#3f6fd1'],
    ['mieszkanie-czynsz', 'Czynsz', '🔑', '#2b9cc4'],
  ]],
  ['podroze', 'Podróże', '🌴', GROUP, [
    ['podroze-kvytky', 'Квитки/проживання', '🎫', '#b5b82e'],
    ['podroze-suveniry', 'Сувеніри', '🎁', '#9b4dca'],
    ['podroze-izha', 'Їжа в подорожі', '🥥', '#2b9cc4'],
    ['podroze-zahalne', 'Загальне', '🧳', '#3f6fd1'],
  ]],
  ['zdrowie', 'Zdrowie', '💊', '#2b9cc4'],
  ['psycholog', 'Psycholog', '🛋️', '#2b9cc4'],
  ['vidpochynok', 'Відпочинок', '🏖️', '#e08a2e'],
  ['kredyt', 'Kredyt', '💲', '#4caf50'],
  ['donate', 'Donate', '🐷', '#e08a2e'],
  ['auto', 'Auto', '🚗', GROUP, [
    ['auto-rozne', 'Różne', '🚙', '#b5b82e'],
    ['auto-paliwo', 'Paliwo', '⛽', '#e08a2e'],
    ['auto-naprawa', 'Naprawa', '🔧', '#3f6fd1'],
    ['auto-ubezpieczenie', 'Ubezpieczenie', '🛡️', '#3f6fd1'],
    ['auto-myjnia', 'Myjnia', '🫧', '#3f6fd1'],
  ]],
  ['multisport', 'MultiSport', '🏋️', '#3f6fd1'],
  ['barber', 'Barber', '✂️', '#4caf50'],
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

  ['r-zabka-1', 'zabka', 'zakupy-zabka'],
  ['r-zabka-2', 'żabka', 'zakupy-zabka'],
  ['r-biedronka', 'biedronka', 'zakupy-produkty'],
  ['r-lidl', 'lidl', 'zakupy-produkty'],
  ['r-auchan', 'auchan', 'zakupy-produkty'],
  ['r-rossmann', 'rossmann', 'zakupy-produkty'],
  ['r-dm', 'dm drogerie', 'zakupy-produkty'],
  ['r-hebe', 'hebe', 'zakupy-produkty'],

  ['r-myjnia', 'myjnia', 'auto-myjnia'],
  ['r-kyivstar', 'kyivstar', 'media-doladowania'],
  ['r-netflix', 'netflix', 'media-netflix'],
  ['r-youtube', 'youtube', 'media-youtube'],
  ['r-apple', 'apple.com/bill', 'media-appleone'],

  ['r-vinted', 'vinted', 'odziez'],
  ['r-halfprice', 'half price', 'odziez'],
  ['r-hm', 'h m', 'odziez'],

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
