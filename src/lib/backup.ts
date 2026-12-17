import { db, setMeta, type Account, type Budget, type Category, type Rule, type Transaction } from '../db'
import { DEFAULT_ACCOUNTS } from '../seed'
import { formatPlain, todayISO } from './format'
import { markAllDirty } from './sync'
import { getTranslations } from './i18n'

interface BackupFile {
  app: 'wydatki'
  version: 1 | 2
  exportedAt: string
  categories: Category[]
  transactions: Transaction[]
  budgets: Budget[]
  rules: Rule[]
  accounts?: Account[]
}

const isTouchDevice = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/**
 * Na iPhonie otwiera arkusz udostępniania ("Zachowaj w Plikach" -> iCloud Drive),
 * na komputerze pobiera plik. Zwraca false, gdy użytkownik anulował.
 */
export async function deliverFile(file: File): Promise<boolean> {
  if (isTouchDevice() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

export async function exportBackup(): Promise<boolean> {
  const data: BackupFile = {
    app: 'wydatki',
    version: 2,
    exportedAt: new Date().toISOString(),
    categories: await db.categories.toArray(),
    transactions: await db.transactions.toArray(),
    budgets: await db.budgets.toArray(),
    rules: await db.rules.toArray(),
    accounts: await db.accounts.toArray(),
  }
  const file = new File([JSON.stringify(data)], `wydatki-kopia-${todayISO()}.json`, { type: 'application/json' })
  const ok = await deliverFile(file)
  if (ok) await setMeta('lastBackup', Date.now())
  return ok
}

export async function readBackup(file: File): Promise<BackupFile> {
  const t = getTranslations()
  const data = JSON.parse(await file.text()) as Partial<BackupFile>
  if (data.app !== 'wydatki' || !Array.isArray(data.categories) || !Array.isArray(data.transactions)) {
    throw new Error(t.backup.invalidFile)
  }
  return { budgets: [], rules: [], ...data } as BackupFile
}

export async function restoreBackup(data: BackupFile) {
  // `clear()` nie uruchamia hooków usuwania — zaznaczamy stare rekordy do synchronizacji (znikną z chmury).
  await markAllDirty()
  await db.transaction('rw', [db.categories, db.transactions, db.budgets, db.rules, db.accounts], async () => {
    await Promise.all([db.categories.clear(), db.transactions.clear(), db.budgets.clear(), db.rules.clear(), db.accounts.clear()])
    await db.categories.bulkAdd(data.categories)
    await db.transactions.bulkAdd(data.transactions)
    await db.budgets.bulkAdd(data.budgets)
    await db.rules.bulkAdd(data.rules)
    await db.accounts.bulkAdd(data.accounts?.length ? data.accounts : DEFAULT_ACCOUNTS)
  })
}

/** CSV zgodny z polskimi ustawieniami Numbers/Excel: średnik + przecinek dziesiętny. */
export async function exportCSV(): Promise<boolean> {
  const tr = getTranslations()
  const [txs, cats] = await Promise.all([db.transactions.orderBy('date').toArray(), db.categories.toArray()])
  const byId = new Map(cats.map((c) => [c.id, c]))
  const esc = (s: string) => (/[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const lines = [tr.backup.csvHeader]
  for (const t of txs) {
    if (t.status !== 'ok' || t.kind === 'transfer') continue
    const c = byId.get(t.categoryId)
    const parent = c?.parentId ? byId.get(c.parentId) : undefined
    const group = parent ? parent.name : (c?.name ?? '')
    const sub = parent ? (c?.name ?? '') : ''
    const amount = (t.kind === 'expense' ? '-' : '') + formatPlain(t.amount)
    lines.push([t.date, t.kind === 'expense' ? tr.backup.csvExpense : tr.backup.csvIncome, amount, group, sub, t.note].map(esc).join(';'))
  }
  const file = new File(['\uFEFF' + lines.join('\n')], `wydatki-${todayISO()}.csv`, { type: 'text/csv' })
  return deliverFile(file)
}
