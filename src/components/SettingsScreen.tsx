import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { CURRENCIES, db, ensureDefaults, getMeta, type Account, type Category, type Currency, type Kind } from '../db'
import { useAccounts } from '../lib/accounts'
import { exportBackup, exportCSV, readBackup, restoreBackup } from '../lib/backup'
import { useCategories } from '../lib/categories'
import { formatMoney, formatPlain, newId, parseSignedAmount } from '../lib/format'
import { useI18n, type Lang } from '../lib/i18n'
import { exportMoneyOkCsv, importMoneyOkCsv } from '../lib/moneyok'
import { getThemeMode, setThemeMode, type ThemeMode } from '../lib/theme'
import { useToast } from './Toast'
import { ImportScreen } from './ImportScreen'
import { RecurringManager } from './RecurringManager'
import { SyncCard } from './SyncCard'
import { CategorySelect } from './TransactionEditor'
import { CatIcon, Sheet } from './ui'

const COLORS = ['#c2397f', '#d04050', '#e08a2e', '#b5b82e', '#4caf50', '#2e9d4f', '#2b9cc4', '#3f6fd1', '#9b4dca', '#8a8a8e']
const EMOJIS = ['🛒', '🍔', '☕', '🏠', '💡', '🚗', '⛽', '🚌', '✈️', '🏖️', '💊', '🐶', '👶', '🎁', '🎓', '📱', '💻', '🎮', '🎬', '📚', '🏋️', '✂️', '👕', '💳', '💰', '⭐']

type Draft = Omit<Category, 'id' | 'order'> & { id?: string; order?: number }

function CategoryEditor({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const toast = useToast()
  const { t } = useI18n()
  const { list } = useCategories()
  const [d, setD] = useState<Draft>(draft)
  const [moveTo, setMoveTo] = useState('')
  const isNew = !draft.id
  const children = list.filter((c) => c.parentId === draft.id)
  const parents = list.filter((c) => c.kind === d.kind && !c.parentId && c.id !== draft.id)
  const txCount = useLiveQuery(() => (draft.id ? db.transactions.where('categoryId').equals(draft.id).count() : 0), [draft.id]) ?? 0

  const siblings = list.filter((c) => c.kind === d.kind && c.parentId === d.parentId && c.id !== draft.id)

  const save = async () => {
    const name = d.name.trim()
    if (!name) return
    const parentChanged = !isNew && draft.parentId !== d.parentId
    const order = isNew || parentChanged ? Math.max(-1, ...siblings.map((s) => s.order)) + 1 : (d.order ?? 0)
    await db.categories.put({ ...d, name, icon: d.icon.trim() || '⭐', id: d.id ?? newId(), order })
    toast(isNew ? t.settings.catAdded : t.settings.catSaved)
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (children.length > 0) {
      window.alert(t.settings.hasChildrenAlert)
      return
    }
    if (txCount > 0 && !moveTo) {
      window.alert(t.settings.moveTxAlert(txCount))
      return
    }
    if (!window.confirm(t.settings.deleteCatConfirm(draft.name))) return
    await db.transaction('rw', [db.categories, db.transactions, db.budgets], async () => {
      if (txCount > 0) await db.transactions.where('categoryId').equals(draft.id!).modify({ categoryId: moveTo })
      await db.budgets.where('categoryId').equals(draft.id!).delete()
      await db.categories.delete(draft.id!)
    })
    toast(t.settings.catDeleted)
    onClose()
  }

  return (
    <Sheet title={isNew ? t.settings.newCategoryTitle : t.settings.editCategoryTitle} onClose={onClose}>
      <div className="row gap center-v">
        <CatIcon cat={d} size={56} />
        <label className="field grow">
          <span>{t.settings.name}</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus={isNew} />
        </label>
      </div>
      <label className="field">
        <span>{t.settings.iconEmoji}</span>
        <input value={d.icon} onChange={(e) => setD({ ...d, icon: e.target.value })} maxLength={8} />
      </label>
      <div className="emoji-row">
        {EMOJIS.map((e) => (
          <button key={e} className={`emoji-btn ${d.icon === e ? 'active' : ''}`} onClick={() => setD({ ...d, icon: e })}>
            {e}
          </button>
        ))}
      </div>
      <div className="color-row">
        {COLORS.map((c) => (
          <button key={c} className={`color-dot ${d.color === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setD({ ...d, color: c })} aria-label={c} />
        ))}
      </div>
      <label className="field">
        <span>{t.settings.parentGroup}</span>
        <select value={d.parentId ?? ''} onChange={(e) => setD({ ...d, parentId: e.target.value || null })} disabled={children.length > 0}>
          <option value="">{t.settings.noParent}</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.icon} {p.name}
            </option>
          ))}
        </select>
      </label>

      {!isNew && txCount > 0 && (
        <label className="field">
          <span>{t.settings.moveTxPrompt(txCount)}</span>
          <CategorySelect kind={d.kind} value={moveTo} onChange={setMoveTo} exclude={draft.id} />
        </label>
      )}

      <div className="row gap">
        {!isNew && (
          <button className="btn danger" onClick={remove}>
            {t.common.delete}
          </button>
        )}
        <button className="btn primary grow" onClick={save} disabled={!d.name.trim()}>
          {t.common.save}
        </button>
      </div>
    </Sheet>
  )
}

function CategoryManager() {
  const { t } = useI18n()
  const { tree, list } = useCategories()
  const [kind, setKind] = useState<Kind>('expense')
  const [editing, setEditing] = useState<Draft | null>(null)

  const move = async (cat: Category, dir: -1 | 1) => {
    const sibs = list.filter((c) => c.kind === cat.kind && c.parentId === cat.parentId).sort((a, b) => a.order - b.order)
    const i = sibs.findIndex((c) => c.id === cat.id)
    const j = i + dir
    if (j < 0 || j >= sibs.length) return
    ;[sibs[i], sibs[j]] = [sibs[j], sibs[i]]
    await db.categories.bulkPut(sibs.map((c, idx) => ({ ...c, order: idx })))
  }

  const row = (c: Category, child: boolean) => (
    <div key={c.id} className={`cat-row ${child ? 'child' : ''}`}>
      <button className="cat-row-main" onClick={() => setEditing(c)}>
        <CatIcon cat={c} size={child ? 28 : 34} />
        <span>{c.name}</span>
      </button>
      <button className="icon-btn small" onClick={() => move(c, -1)} aria-label={t.settings.moveUpAria}>
        ↑
      </button>
      <button className="icon-btn small" onClick={() => move(c, 1)} aria-label={t.settings.moveDownAria}>
        ↓
      </button>
    </div>
  )

  return (
    <section className="card">
      <h3>{t.settings.categories}</h3>
      <div className="segmented">
        <button className={kind === 'expense' ? 'active' : ''} onClick={() => setKind('expense')}>
          {t.common.expenses}
        </button>
        <button className={kind === 'income' ? 'active' : ''} onClick={() => setKind('income')}>
          {t.common.incomes}
        </button>
      </div>
      {tree(kind).map((g) => (
        <div key={g.id}>
          {row(g, false)}
          {g.children.map((c) => row(c, true))}
        </div>
      ))}
      <button className="btn" onClick={() => setEditing({ name: '', icon: '⭐', color: COLORS[7], parentId: null, kind })}>
        {t.settings.newCategory}
      </button>
      {editing && <CategoryEditor draft={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

type AccDraft = Omit<Account, 'id' | 'order'> & { id?: string; order?: number }

function AccountEditor({
  draft,
  currentBalance,
  onClose,
}: {
  draft: AccDraft
  currentBalance: number
  onClose: () => void
}) {
  const toast = useToast()
  const { t } = useI18n()
  const { list } = useAccounts()
  const [d, setD] = useState<AccDraft>(draft)
  const [balStr, setBalStr] = useState(formatPlain(currentBalance).replace(/,00$/, ''))
  const isNew = !draft.id

  const save = async () => {
    const name = d.name.trim()
    if (!name) return
    const targetBal = balStr.trim() === '' ? 0 : parseSignedAmount(balStr)
    if (targetBal === null) return
    const nextInitialBalance = isNew ? targetBal : draft.initialBalance + (targetBal - currentBalance)
    await db.accounts.put({
      ...d,
      id: d.id ?? newId(),
      name,
      icon: d.icon.trim() || '💳',
      initialBalance: nextInitialBalance,
      order: d.order ?? list.length,
    })
    toast(isNew ? t.accounts.added : t.accounts.saved)
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (!window.confirm(t.accounts.deleteConfirm(draft.name))) return
    await db.accounts.delete(draft.id)
    toast(t.accounts.deleted)
    onClose()
  }

  return (
    <Sheet title={isNew ? t.accounts.newTitle : t.accounts.editTitle} onClose={onClose}>
      <div className="row gap center-v">
        <CatIcon cat={d} size={56} />
        <label className="field grow">
          <span>{t.accounts.name}</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus={isNew} />
        </label>
      </div>
      <div className="row gap">
        <label className="field grow">
          <span>{t.accounts.currency}</span>
          <select value={d.currency} onChange={(e) => setD({ ...d, currency: e.target.value as Currency })}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow">
          <span>{t.accounts.balance}</span>
          <input inputMode="decimal" value={balStr} onChange={(e) => setBalStr(e.target.value)} />
        </label>
      </div>
      <div className="color-row">
        {COLORS.map((c) => (
          <button key={c} className={`color-dot ${d.color === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setD({ ...d, color: c })} aria-label={c} />
        ))}
      </div>
      {!isNew && (
        <label className="row gap center-v" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={!!d.archived} onChange={(e) => setD({ ...d, archived: e.target.checked })} style={{ width: 'auto' }} />
          <span>{t.accounts.archived}</span>
        </label>
      )}
      <div className="row gap">
        {!isNew && list.length > 1 && (
          <button className="btn danger" onClick={remove}>
            {t.common.delete}
          </button>
        )}
        <button className="btn primary grow" onClick={save} disabled={!d.name.trim()}>
          {t.common.save}
        </button>
      </div>
    </Sheet>
  )
}

function AccountsManager() {
  const { t } = useI18n()
  const { list, balances } = useAccounts()
  const [editing, setEditing] = useState<AccDraft | null>(null)

  return (
    <section className="card">
      <h3>{t.accounts.title}</h3>
      {list.map((a) => {
        const bal = balances.get(a.id) ?? a.initialBalance
        return (
          <button key={a.id} className={`cat-row cat-row-main ${a.archived ? 'dim' : ''}`} onClick={() => setEditing(a)}>
            <CatIcon cat={a} size={34} />
            <span className="grow">{a.name}</span>
            <span className="account-balance">{formatMoney(bal, a.currency)}</span>
          </button>
        )
      })}
      <button className="btn" onClick={() => setEditing({ name: '', currency: 'PLN', icon: '💳', color: COLORS[7], initialBalance: 0 })}>
        {t.accounts.newAccount}
      </button>
      {editing && (
        <AccountEditor
          draft={editing}
          currentBalance={editing.id ? (balances.get(editing.id) ?? editing.initialBalance) : 0}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  )
}

export function SettingsScreen() {
  const toast = useToast()
  const { lang, setLang, locale, t } = useI18n()
  const { list } = useCategories()
  const { active: activeAccounts } = useAccounts()
  const fileRef = useRef<HTMLInputElement>(null)
  const moneyOkRef = useRef<HTMLInputElement>(null)
  const [section, setSection] = useState<'menu' | 'categories' | 'accounts' | 'recurring' | 'import' | 'data' | 'advanced'>('menu')
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const info = useLiveQuery(async () => ({ last: await getMeta<number>('lastBackup'), count: await db.transactions.count() }), [])
  const recurringCount = useLiveQuery(() => db.recurring.count(), []) ?? 0
  const reviewCount = useLiveQuery(() => db.transactions.where('status').equals('review').count(), []) ?? 0

  const checkForUpdates = async () => {
    setCheckingUpdate(true)
    try {
      const reg = await navigator.serviceWorker?.getRegistration?.()
      if (!reg) {
        window.location.reload()
        return
      }
      await reg.update()
      const waiting = reg.waiting ?? reg.installing
      if (waiting) {
        toast(lang === 'uk' ? 'Завантажую нову версію…' : lang === 'pl' ? 'Pobieram nową wersję…' : 'Downloading update…')
        waiting.addEventListener('statechange', () => {
          if (waiting.state === 'installed' || waiting.state === 'activated') {
            window.location.reload()
          }
        })
        window.setTimeout(() => window.location.reload(), 1200)
      } else {
        toast(lang === 'uk' ? 'У вас остання версія' : lang === 'pl' ? 'Masz najnowszą wersję' : 'You have the latest version')
      }
    } catch {
      window.location.reload()
    } finally {
      setCheckingUpdate(false)
    }
  }

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  const changeTheme = (mode: ThemeMode) => {
    setTheme(mode)
    setThemeMode(mode)
  }

  const onRestore = async (file: File) => {
    try {
      const data = await readBackup(file)
      const when = new Date(data.exportedAt).toLocaleString(locale)
      if (!window.confirm(t.settings.restoreConfirm(when, data.transactions.length))) return
      await restoreBackup(data)
      toast(t.settings.restoreSuccess)
    } catch (e) {
      window.alert(t.settings.restoreFailed((e as Error).message))
    }
  }

  const backupCard = (
    <section className="card">
      <h3>{t.settings.backup}</h3>
      <p className="hint">{t.settings.backupHint}</p>
      <p className="muted small">
        {t.settings.backupMeta(info?.last ? new Date(info.last).toLocaleString(locale) : t.settings.never, info?.count ?? 0)}
      </p>
      <div className="stack">
        <button className="btn primary" onClick={() => exportBackup().then((ok) => ok && toast(t.common.backupSaved)).catch((e) => window.alert(e.message))}>
          {t.settings.saveBackup}
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          {t.settings.restoreFromFile}
        </button>
        <button className="btn" onClick={() => exportCSV().catch((e) => window.alert(e.message))}>
          {t.settings.exportCsv}
        </button>
        <button className="btn" onClick={() => moneyOkRef.current?.click()}>
          {t.moneyok.importBtn}
        </button>
        <button className="btn" onClick={() => exportMoneyOkCsv().then((ok) => ok && toast(t.moneyok.exportDone)).catch((e) => window.alert(e.message))}>
          {t.moneyok.exportBtn}
        </button>
      </div>
      <input
        ref={moneyOkRef}
        type="file"
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const res = await importMoneyOkCsv(f)
            toast(t.moneyok.importDone(res.added, res.duplicates, res.accountsCreated, res.categoriesCreated))
          } catch (err) {
            window.alert(t.moneyok.importFailed((err as Error).message))
          }
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onRestore(f)
          e.target.value = ''
        }}
      />
    </section>
  )

  const wipeAllData = async () => {
    const msg =
      lang === 'uk'
        ? 'Ви впевнені, що хочете стерти ВСІ локальні дані (транзакції, бюджети, рахунки, категорії, правила, автоплатежі)? Цю дію неможливо скасувати.'
        : lang === 'pl'
          ? 'Czy na pewno chcesz usunąć WSZYSTKIE lokalne dane (transakcje, budżety, konta, kategorie, reguły, płatności cykliczne)? Tej operacji nie można cofnąć.'
          : 'Are you sure you want to delete ALL local data (transactions, budgets, accounts, categories, rules, recurring payments)? This cannot be undone.'
    if (!window.confirm(msg)) return
    await db.transaction(
      'rw',
      [db.categories, db.transactions, db.budgets, db.rules, db.accounts, db.recurring, db.outbox, db.meta],
      async () => {
        await Promise.all([
          db.categories.clear(),
          db.transactions.clear(),
          db.budgets.clear(),
          db.rules.clear(),
          db.accounts.clear(),
          db.recurring.clear(),
          db.outbox.clear(),
          db.meta.clear(),
        ])
      },
    )
    localStorage.removeItem('wydatki-shared-adjust')
    await ensureDefaults()
    toast(lang === 'uk' ? 'Усі локальні дані стерто' : lang === 'pl' ? 'Wszystkie lokalne dane zostały usunięte' : 'All local data cleared')
  }

  const advancedCard = (
    <section className="card">
      <h3>{lang === 'uk' ? '⚙️ Додаткові (Zaawansowane)' : lang === 'pl' ? '⚙️ Zaawansowane' : '⚙️ Advanced'}</h3>
      <button className="btn danger" onClick={wipeAllData}>
        {lang === 'uk' ? '🗑️ Стерти всі дані' : lang === 'pl' ? '🗑️ Wyczyść wszystkie dane' : '🗑️ Delete all data'}
      </button>
      <p className="hint" style={{ marginTop: 8 }}>
        {lang === 'uk'
          ? 'Очищає локальну базу на цьому пристрої та відновлює стандартні категорії, рахунки й правила. Якщо увімкнена синхронізація Supabase, хмарні копії потрібно очищати окремо.'
          : lang === 'pl'
            ? 'Czyści lokalną bazę na tym urządzeniu i przywraca domyślne kategorie, konta i reguły. Jeśli masz włączoną synchronizację Supabase, dane w chmurze usuń osobno.'
            : 'Clears the local database on this device and restores default categories, accounts, and rules. If Supabase sync is enabled, cloud data must be cleared separately.'}
      </p>
    </section>
  )

  if (
    section === 'categories' ||
    section === 'accounts' ||
    section === 'recurring' ||
    section === 'import' ||
    section === 'data' ||
    section === 'advanced'
  ) {
    return (
      <div className="screen">
        <div className="sub-header">
          <button className="back-btn" onClick={() => setSection('menu')}>
            ‹ {t.tabs.settings}
          </button>
        </div>
        {section === 'categories' ? (
          <CategoryManager />
        ) : section === 'accounts' ? (
          <AccountsManager />
        ) : section === 'recurring' ? (
          <RecurringManager />
        ) : section === 'import' ? (
          <ImportScreen />
        ) : section === 'data' ? (
          backupCard
        ) : (
          advancedCard
        )}
      </div>
    )
  }

  return (
    <div className="screen">
      <section className="card">
        <button className="menu-item" onClick={() => setSection('categories')}>
          <span className="menu-item-title">{t.settings.categoriesMenu}</span>
          <span className="menu-item-right">
            <span>{list.length}</span>
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('accounts')}>
          <span className="menu-item-title">{t.accounts.menu}</span>
          <span className="menu-item-right">
            <span>{activeAccounts.length}</span>
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('recurring')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '🔁 Автоплатежі' : lang === 'pl' ? '🔁 Płatności cykliczne' : '🔁 Recurring payments'}
          </span>
          <span className="menu-item-right">
            <span>{recurringCount}</span>
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('import')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '📥 Імпорт PDF' : lang === 'pl' ? '📥 Import PDF' : '📥 Import PDF'}
          </span>
          <span className="menu-item-right">
            {reviewCount > 0 && <span>{reviewCount}</span>}
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('data')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '📦 Експорт та імпорт' : lang === 'pl' ? '📦 Eksport i import' : '📦 Export & import'}
          </span>
          <span className="menu-item-right">
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('advanced')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '⚙️ Додаткові' : lang === 'pl' ? '⚙️ Zaawansowane' : '⚙️ Advanced'}
          </span>
          <span className="menu-item-right">
            <span className="menu-chev">›</span>
          </span>
        </button>
      </section>

      <section className="card">
        <h3>{t.settings.appearance}</h3>
        <div className="segmented">
          {(
            [
              ['auto', t.settings.themeAuto],
              ['light', t.settings.themeLight],
              ['dark', t.settings.themeDark],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={theme === id ? 'active' : ''} onClick={() => changeTheme(id)}>
              {label}
            </button>
          ))}
        </div>
        <p className="hint">{t.settings.appearanceHint}</p>
      </section>

      <section className="card">
        <h3>{t.settings.language}</h3>
        <div className="segmented">
          {(
            [
              ['pl', 'Polski'],
              ['uk', 'Українська'],
              ['en', 'English'],
            ] as const satisfies readonly [Lang, string][]
          ).map(([id, label]) => (
            <button key={id} className={lang === id ? 'active' : ''} onClick={() => setLang(id)}>
              {label}
            </button>
          ))}
        </div>
        <p className="hint">{t.settings.languageHint}</p>
      </section>

      <SyncCard />

      <section className="card">
        <h3>{t.settings.about}</h3>
        <p className="muted small">{t.settings.aboutText(persisted)}</p>
        <button className="btn" onClick={checkForUpdates} disabled={checkingUpdate} style={{ marginTop: 10 }}>
          {checkingUpdate
            ? lang === 'uk'
              ? 'Перевіряю…'
              : lang === 'pl'
                ? 'Sprawdzam…'
                : 'Checking…'
            : lang === 'uk'
              ? '🔄 Перевірити оновлення'
              : lang === 'pl'
                ? '🔄 Sprawdź aktualizacje'
                : '🔄 Check for updates'}
        </button>
      </section>
    </div>
  )
}
