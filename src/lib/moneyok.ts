import { CURRENCIES, db, type Account, type Category, type Currency, type Kind, type Transaction } from '../db'
import { computeBalances } from './accounts'
import { deliverFile } from './backup'
import { newId, todayISO } from './format'

const EXPENSE_ALIASES: Record<string, string> = {
  'produkty/chemia': 'zakupy-produkty',
  'żabka': 'zakupy-zabka',
  'doładowanie': 'media-doladowania',
  'doładowania': 'media-doladowania',
  'internet': 'media-internet',
  'appleone': 'media-appleone',
  'youtube premium': 'media-youtube',
  'amazon prime': 'media-amazon',
  'netflix': 'media-netflix',
  'inne(media)': 'media-inne',
  'inne (media)': 'media-inne',
  'czynsz': 'mieszkanie-czynsz',
  'inne do mieszkania': 'mieszkanie-inne',
  'inne domowe': 'mieszkanie-inne',
  'квитки/проїзд': 'podroze-kvytky',
  'квитки/проживання': 'podroze-kvytky',
  'їжа подорож': 'podroze-izha',
  'їжа в подорожі': 'podroze-izha',
  'загальне': 'podroze-zahalne',
  'сувеніри': 'podroze-suveniry',
  'paliwo': 'auto-paliwo',
  'różne': 'auto-rozne',
  'naprawa': 'auto-naprawa',
  'myjnia': 'auto-myjnia',
  'ubezpieczenie': 'auto-ubezpieczenie',
  'inne': 'inne',
  'zdrowie': 'zdrowie',
  'odzież': 'odziez',
  'відпочинок': 'vidpochynok',
  'psycholog': 'psycholog',
  'barber': 'barber',
  'kredyt': 'kredyt',
  'donate': 'donate',
  'multisport': 'multisport',
}

const INCOME_ALIASES: Record<string, string> = {
  'wypłata': 'wynagrodzenie',
  'wynagrodzenie': 'wynagrodzenie',
  'other': 'przychody-inne',
  'inne przychody': 'przychody-inne',
}

const GROUP_PRESETS: Record<string, { icon: string; color: string }> = {
  zakupy: { icon: '🛒', color: '#c2397f' },
  media: { icon: '📺', color: '#c2397f' },
  mieszkanie: { icon: '🏠', color: '#c2397f' },
  'podróże': { icon: '🌴', color: '#c2397f' },
  auto: { icon: '🚗', color: '#c2397f' },
}

const PRESET_NEW_CATEGORIES: Record<string, { icon: string; color: string; parentId: string | null }> = {
  'przekąski/praca': { icon: '🥨', color: '#e08a2e', parentId: 'zakupy' },
  'glovo': { icon: '🛵', color: '#f59e0b', parentId: null },
  'батьки': { icon: '👨‍👩‍👦', color: '#2b9cc4', parentId: null },
}

const ACCOUNT_PRESETS: Record<string, { icon: string; color: string }> = {
  'złoty': { icon: '💳', color: '#4b8df8' },
  'euro kredyt': { icon: '💶', color: '#4caf50' },
  'euro moje': { icon: '💶', color: '#2b9cc4' },
  'euro  urodziny': { icon: '🎂', color: '#c2397f' },
  'euro urodziny': { icon: '🎂', color: '#c2397f' },
  'euro  mia батьки': { icon: '👶', color: '#9b4dca' },
  'euro mia батьки': { icon: '👶', color: '#9b4dca' },
  'euro wspólne mama tato': { icon: '🏠', color: '#e08a2e' },
  'dług mama': { icon: '🤝', color: '#d04050' },
  'dług borsuk': { icon: '🤝', color: '#8a8a8e' },
  'czk': { icon: '🪙', color: '#b5b82e' },
}

export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const clean = text.replace(/^\uFEFF/, '')

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === '\t') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function norm(s: string): string {
  return s.trim().toLowerCase()
}

function toCurrency(raw: string): Currency {
  const up = raw.trim().toUpperCase() as Currency
  return CURRENCIES.includes(up) ? up : 'PLN'
}

export async function importMoneyOkCsv(file: File): Promise<{
  added: number
  duplicates: number
  accountsCreated: number
  categoriesCreated: number
}> {
  const text = await file.text()
  const rows = parseTsv(text)
  if (rows.length < 2) throw new Error('Empty or invalid MoneyOK CSV file.')

  const header = rows[0].map((h) => norm(h))
  if (header[0] !== 'date' || header[1] !== 'amount' || header[2] !== 'currency' || header[3] !== 'account' || header[4] !== 'category') {
    throw new Error('Unrecognized MoneyOK CSV header.')
  }

  const existingCats = await db.categories.toArray()
  const catById = new Map(existingCats.map((c) => [c.id, c]))
  const catByKey = new Map<string, Category>()
  for (const c of existingCats) {
    catByKey.set(`${c.kind}:${norm(c.name)}`, c)
  }

  const existingAccs = await db.accounts.orderBy('order').toArray()
  const accByKey = new Map<string, Account>()
  for (const a of existingAccs) {
    accByKey.set(`${norm(a.name)}:${a.currency}`, a)
  }

  const newAccounts: Account[] = []
  const newCategories: Category[] = []
  let nextAccOrder = existingAccs.length

  const ensureAccount = (rawName: string, currency: Currency): Account | undefined => {
    const trimmed = rawName.trim()
    if (!trimmed || trimmed === '/deleted/') return undefined
    const key = `${norm(trimmed)}:${currency}`
    const found = accByKey.get(key)
    if (found) return found
    const preset = ACCOUNT_PRESETS[norm(trimmed)]
    const acc: Account = {
      id: newId(),
      name: trimmed,
      currency,
      icon: preset?.icon ?? (currency === 'EUR' ? '💶' : currency === 'CZK' ? '🪙' : '💳'),
      color: preset?.color ?? '#4b8df8',
      initialBalance: 0,
      order: nextAccOrder++,
    }
    accByKey.set(key, acc)
    newAccounts.push(acc)
    return acc
  }

  const ensureCategory = (rawName: string, rawGroup: string, kind: 'expense' | 'income'): Category => {
    const trimmed = rawName.trim() || 'Inne'
    const nName = norm(trimmed)
    const aliases = kind === 'expense' ? EXPENSE_ALIASES : INCOME_ALIASES
    const aliasId = aliases[nName]
    if (aliasId && catById.has(aliasId)) return catById.get(aliasId)!

    const direct = catByKey.get(`${kind}:${nName}`)
    if (direct) return direct

    let parentId: string | null = null
    const grpTrimmed = rawGroup.trim()
    if (grpTrimmed && norm(grpTrimmed) !== nName) {
      const grpKey = `${kind}:${norm(grpTrimmed)}`
      let parent = catByKey.get(grpKey)
      if (!parent) {
        const gPreset = GROUP_PRESETS[norm(grpTrimmed)]
        parent = {
          id: newId(),
          name: grpTrimmed,
          parentId: null,
          icon: gPreset?.icon ?? '📁',
          color: gPreset?.color ?? '#c2397f',
          order: existingCats.length + newCategories.length,
          kind,
        }
        catById.set(parent.id, parent)
        catByKey.set(grpKey, parent)
        newCategories.push(parent)
      }
      parentId = parent.id
    }
    const preset = PRESET_NEW_CATEGORIES[nName]
    if (!parentId && preset?.parentId && catById.has(preset.parentId)) {
      parentId = preset.parentId
    }

    const cat: Category = {
      id: newId(),
      name: trimmed,
      parentId,
      icon: preset?.icon ?? '⭐',
      color: preset?.color ?? '#8a8a8e',
      order: existingCats.length + newCategories.length,
      kind,
    }
    catById.set(cat.id, cat)
    catByKey.set(`${kind}:${nName}`, cat)
    newCategories.push(cat)
    return cat
  }

  const existingKeys = new Set((await db.transactions.toArray()).map((t) => t.importKey).filter((k): k is string => !!k))
  const targetBalances = new Map<string, number>()
  const toAdd: Transaction[] = []
  const occCounts = new Map<string, number>()
  let duplicates = 0
  const now = Date.now()

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    if (!r || !r.some((c) => c.trim() !== '') || r.length < 6) continue

    const [rawDate, rawAmt, rawCur, rawAcc, rawCat, rawGroup, rawNote = ''] = r
    const cur = toCurrency(rawCur)
    const numAmt = Number(rawAmt.trim().replace(',', '.'))
    if (!Number.isFinite(numAmt)) continue
    const minor = Math.round(numAmt * 100)

    if (rawCat.trim() === 'Account balance') {
      const acc = ensureAccount(rawAcc, cur)
      if (acc) targetBalances.set(acc.id, minor)
      continue
    }

    const date = rawDate.trim().replace(/\./g, '-')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue

    const acc = ensureAccount(rawAcc, cur)

    if (rawCat.trim() === 'Transfer') {
      const absAmt = Math.abs(minor)
      if (absAmt === 0) continue
      const grp = rawGroup.trim()
      const m = grp.match(/^(.+?)\s*\(\+([0-9.,]+)\)$/)
      const toName = (m ? m[1] : grp).trim()
      const toAmt = m ? Math.round(Number(m[2].replace(',', '.')) * 100) : absAmt

      let toAcc: Account | undefined
      if (toName && toName !== '/deleted/') {
        const candidates = [...accByKey.values()].filter((a) => norm(a.name) === norm(toName))
        toAcc = candidates.length === 1 ? candidates[0] : ensureAccount(toName, m ? 'PLN' : cur)
      }

      const baseKey = `moneyok:${date}:transfer:${cur}:${absAmt}:${norm(rawAcc)}:${norm(grp)}`
      const occ = (occCounts.get(baseKey) ?? 0) + 1
      occCounts.set(baseKey, occ)
      const importKey = `${baseKey}:${occ}`
      if (existingKeys.has(importKey)) {
        duplicates++
        continue
      }
      existingKeys.add(importKey)

      toAdd.push({
        id: newId(),
        date,
        amount: absAmt,
        categoryId: '',
        note: rawNote.trim(),
        kind: 'transfer',
        currency: cur,
        accountId: acc?.id,
        toAccountId: toAcc?.id,
        toAccountName: toAcc ? toAcc.name : toName || '/deleted/',
        toAmount: toAmt,
        toCurrency: toAcc?.currency,
        source: 'import',
        status: 'ok',
        account: acc?.name ?? rawAcc.trim(),
        importKey,
        createdAt: now,
        updatedAt: now,
      })
      continue
    }

    const absAmt = Math.abs(minor)
    if (absAmt === 0) continue
    const kind: Kind = minor < 0 ? 'expense' : 'income'
    const cat = ensureCategory(rawCat, rawGroup, kind)

    const baseKey = `moneyok:${date}:${kind}:${cur}:${absAmt}:${norm(rawAcc)}:${norm(rawCat)}`
    const occ = (occCounts.get(baseKey) ?? 0) + 1
    occCounts.set(baseKey, occ)
    const importKey = `${baseKey}:${occ}`
    if (existingKeys.has(importKey)) {
      duplicates++
      continue
    }
    existingKeys.add(importKey)

    toAdd.push({
      id: newId(),
      date,
      amount: absAmt,
      categoryId: cat.id,
      note: rawNote.trim(),
      kind,
      currency: cur,
      accountId: acc?.id,
      source: 'import',
      status: 'ok',
      account: acc?.name ?? rawAcc.trim(),
      importKey,
      createdAt: now,
      updatedAt: now,
    })
  }

  await db.transaction('rw', [db.categories, db.accounts, db.transactions], async () => {
    if (newCategories.length > 0) await db.categories.bulkAdd(newCategories)
    if (newAccounts.length > 0) await db.accounts.bulkAdd(newAccounts)
    if (toAdd.length > 0) await db.transactions.bulkAdd(toAdd)

    if (targetBalances.size > 0) {
      const allAccs = await db.accounts.toArray()
      const okTxs = await db.transactions.where('status').equals('ok').toArray()
      const computed = computeBalances(allAccs, okTxs)
      const accUpdates: Account[] = []
      for (const a of allAccs) {
        const target = targetBalances.get(a.id)
        if (target === undefined) continue
        const current = computed.get(a.id) ?? a.initialBalance
        const delta = target - current
        if (delta !== 0) {
          accUpdates.push({ ...a, initialBalance: a.initialBalance + delta })
        }
      }
      if (accUpdates.length > 0) await db.accounts.bulkPut(accUpdates)
    }
  })

  return {
    added: toAdd.length,
    duplicates,
    accountsCreated: newAccounts.length,
    categoriesCreated: newCategories.length,
  }
}

function q(s: string): string {
  return `"${s.replace(/"/g, '""')}"`
}

function fmtNum(minor: number): string {
  return Number((minor / 100).toFixed(2)).toString()
}

export async function exportMoneyOkCsv(): Promise<boolean> {
  const [accounts, categories, allTxs] = await Promise.all([
    db.accounts.orderBy('order').toArray(),
    db.categories.toArray(),
    db.transactions.where('status').equals('ok').toArray(),
  ])

  const accById = new Map(accounts.map((a) => [a.id, a]))
  const catById = new Map(categories.map((c) => [c.id, c]))
  const balances = computeBalances(accounts, allTxs)
  const defaultAcc = accounts.find((a) => a.currency === 'PLN' && !a.archived) ?? accounts[0]
  const todayDot = todayISO().replace(/-/g, '.')

  const lines: string[] = [
    [q('Date'), q('Amount'), q('Currency'), q('Account'), q('Category'), q('Category group'), q('Note')].join('\t'),
  ]

  // 1. Account balances
  for (const a of accounts) {
    const bal = balances.get(a.id) ?? 0
    lines.push([q(todayDot), fmtNum(bal), a.currency, q(a.name), q('Account balance'), '', q('')].join('\t'))
  }

  const sorted = [...allTxs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const transfers = sorted.filter((t) => t.kind === 'transfer')
  const incomes = sorted.filter((t) => t.kind === 'income')
  const expenses = sorted.filter((t) => t.kind === 'expense')

  const blankSep = '\t\t\t\t\t\t'

  // 2. Transfers
  if (transfers.length > 0) {
    lines.push(blankSep)
    for (const t of transfers) {
      const fromAcc = (t.accountId && accById.get(t.accountId)) || defaultAcc
      const cur = t.currency ?? fromAcc?.currency ?? 'PLN'
      const fromName = fromAcc?.name ?? t.account ?? 'Złoty'
      const toAcc = t.toAccountId ? accById.get(t.toAccountId) : undefined
      const toName = toAcc?.name ?? t.toAccountName ?? '/deleted/'
      const toAmt = t.toAmount ?? t.amount
      const grp = toAmt !== t.amount || (toAcc && toAcc.currency !== cur) ? `${toName} (+${fmtNum(toAmt)})` : toName
      lines.push([q(t.date.replace(/-/g, '.')), fmtNum(-t.amount), cur, q(fromName), q('Transfer'), q(grp), q(t.note)].join('\t'))
    }
  }

  // 3. Incomes
  if (incomes.length > 0) {
    lines.push(blankSep)
    for (const t of incomes) {
      const acc = (t.accountId && accById.get(t.accountId)) || defaultAcc
      const cur = t.currency ?? acc?.currency ?? 'PLN'
      const accName = acc?.name ?? t.account ?? 'Złoty'
      const cat = catById.get(t.categoryId)
      const parent = cat?.parentId ? catById.get(cat.parentId) : undefined
      lines.push(
        [q(t.date.replace(/-/g, '.')), fmtNum(t.amount), cur, q(accName), q(cat?.name ?? 'Other'), q(parent?.name ?? ''), q(t.note)].join('\t'),
      )
    }
  }

  // 4. Expenses
  if (expenses.length > 0) {
    lines.push(blankSep)
    for (const t of expenses) {
      const acc = (t.accountId && accById.get(t.accountId)) || defaultAcc
      const cur = t.currency ?? acc?.currency ?? 'PLN'
      const accName = acc?.name ?? t.account ?? 'Złoty'
      const cat = catById.get(t.categoryId)
      const parent = cat?.parentId ? catById.get(cat.parentId) : undefined
      lines.push(
        [q(t.date.replace(/-/g, '.')), fmtNum(-t.amount), cur, q(accName), q(cat?.name ?? 'Inne'), q(parent?.name ?? ''), q(t.note)].join('\t'),
      )
    }
  }

  const file = new File([lines.join('\n')], `MoneyOK-${todayISO()}.csv`, { type: 'text/tab-separated-values;charset=utf-8' })
  return deliverFile(file)
}
