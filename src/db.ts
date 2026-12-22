import Dexie, { type EntityTable, type Table } from 'dexie'
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, DEFAULT_RULES } from './seed'

export type Currency = 'PLN' | 'EUR' | 'CZK' | 'USD' | 'UAH'
export const CURRENCIES: Currency[] = ['PLN', 'EUR', 'CZK', 'USD', 'UAH']

export type Kind = 'expense' | 'income' | 'transfer'

export interface Account {
  id: string
  name: string
  currency: Currency
  icon: string
  color: string
  /** grosze / centy */
  initialBalance: number
  order: number
  archived?: boolean
}

export interface Category {
  id: string
  name: string
  parentId: string | null
  icon: string
  color: string
  order: number
  kind: Kind
}

export interface Transaction {
  id: string
  /** YYYY-MM-DD (czas lokalny) */
  date: string
  /** kwota w groszach, zawsze dodatnia; znak wynika z `kind` */
  amount: number
  categoryId: string
  note: string
  kind: Kind
  currency?: Currency
  accountId?: string
  toAccountId?: string
  toAccountName?: string
  toAmount?: number
  toCurrency?: Currency
  source: 'manual' | 'import'
  /** 'review' = czeka na sprawdzenie po imporcie, 'ignored' = pominięty transfer */
  status: 'ok' | 'review' | 'ignored'
  /** Wspólne rozliczenia: kto zapłacił i jak dzielimy wydatek. */
  paidBy?: 'me' | 'partner'
  split?: 'personal' | 'half' | 'full' | 'gift'
  account?: string
  importKey?: string
  rawDescription?: string
  matchedRule?: string
  suggestedAction?: 'ok' | 'ignore'
  createdAt: number
  updatedAt: number
}

export interface Budget {
  /** `${month}:${categoryId}` */
  id: string
  /** YYYY-MM */
  month: string
  categoryId: string
  /** grosze */
  amount: number
}

export interface Rule {
  id: string
  pattern: string
  categoryId: string
  action?: 'categorize' | 'ignore'
  createdAt: number
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom_days'

export interface Recurring {
  id: string
  name: string
  kind: 'expense' | 'income'
  /** grosze / centy */
  amount: number
  currency: Currency
  categoryId: string
  accountId?: string
  frequency: RecurringFrequency
  /** używane gdy frequency === 'custom_days' */
  intervalDays?: number
  /** YYYY-MM-DD */
  nextDate: string
  /** 'auto' = zapisuje od razu ('ok'), 'review' = wrzuca do kolejki sprawdzenia ('review') */
  mode: 'auto' | 'review'
  active: boolean
  createdAt: number
}

export interface Meta {
  key: string
  value: unknown
}

/** Kolejka zmian czekających na wysłanie do chmury (klucz: tabela + id rekordu). */
export interface OutboxItem {
  table: SyncTable
  id: string
  ts: number
}

export type SyncTable = 'categories' | 'transactions' | 'budgets' | 'rules' | 'accounts'

export const db = new Dexie('wydatki') as Dexie & {
  categories: EntityTable<Category, 'id'>
  transactions: EntityTable<Transaction, 'id'>
  budgets: EntityTable<Budget, 'id'>
  rules: EntityTable<Rule, 'id'>
  accounts: EntityTable<Account, 'id'>
  recurring: EntityTable<Recurring, 'id'>
  meta: EntityTable<Meta, 'key'>
  outbox: Table<OutboxItem, [string, string]>
}

db.version(1).stores({
  categories: 'id, parentId, kind, order',
  transactions: 'id, date, categoryId, status, importKey, createdAt',
  budgets: 'id, month, categoryId',
  rules: 'id, categoryId',
  meta: 'key',
})

db.version(2)
  .stores({
    categories: 'id, parentId, kind, order',
    transactions: 'id, date, categoryId, status, importKey, createdAt, accountId',
    budgets: 'id, month, categoryId',
    rules: 'id, categoryId',
    accounts: 'id, currency, order',
    meta: 'key',
  })
  .upgrade(async (tx) => {
    if ((await tx.table('accounts').count()) === 0) {
      await tx.table('accounts').bulkAdd(DEFAULT_ACCOUNTS)
    }
  })

db.version(3).stores({
  categories: 'id, parentId, kind, order',
  transactions: 'id, date, categoryId, status, importKey, createdAt, accountId',
  budgets: 'id, month, categoryId',
  rules: 'id, categoryId',
  accounts: 'id, currency, order',
  meta: 'key',
  outbox: '[table+id], ts',
})

db.version(4).stores({
  categories: 'id, parentId, kind, order',
  transactions: 'id, date, categoryId, status, importKey, createdAt, accountId',
  budgets: 'id, month, categoryId',
  rules: 'id, categoryId',
  accounts: 'id, currency, order',
  recurring: 'id, nextDate, active',
  meta: 'key',
  outbox: '[table+id], ts',
})

db.on('populate', (tx) => {
  tx.table('categories').bulkAdd(DEFAULT_CATEGORIES)
  tx.table('rules').bulkAdd(DEFAULT_RULES)
  tx.table('accounts').bulkAdd(DEFAULT_ACCOUNTS)
})

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key)
  return row?.value as T | undefined
}

export function setMeta(key: string, value: unknown) {
  return db.meta.put({ key, value })
}

export async function ensureDefaultCategories() {
  if ((await db.categories.count()) === 0) {
    await db.categories.bulkAdd(DEFAULT_CATEGORIES)
  }
}

export async function ensureDefaultAccount() {
  if ((await db.accounts.count()) === 0) {
    await db.accounts.bulkAdd(DEFAULT_ACCOUNTS)
  }
}

export async function ensureDefaultRules() {
  const seeded = await getMeta<boolean>('rulesSeeded')
  if (seeded) return
  if ((await db.rules.count()) === 0) {
    await db.rules.bulkAdd(DEFAULT_RULES)
  }
  await setMeta('rulesSeeded', true)
}

export async function ensureDefaults(options?: { seedRules?: boolean }) {
  await ensureDefaultCategories()
  await ensureDefaultAccount()
  if (options?.seedRules ?? true) {
    await ensureDefaultRules()
  }
}
