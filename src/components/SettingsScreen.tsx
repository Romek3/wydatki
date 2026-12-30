import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { CURRENCIES, db, getMeta, type Account, type Category, type Currency, type Kind } from '../db'
import { useAccounts } from '../lib/accounts'
import { exportBackup, exportCSV, readBackup, restoreBackup } from '../lib/backup'
import { useCategories } from '../lib/categories'
import { formatMoney, formatPlain, newId, parseSignedAmount } from '../lib/format'
import { useI18n, type Lang } from '../lib/i18n'
import { useSwipeBack } from '../lib/useSwipeBack'
import { exportMoneyOkCsv, importMoneyOkCsv } from '../lib/moneyok'
import { clearSelectedData, syncAvailable, useSyncState } from '../lib/sync'
import { getThemeMode, setThemeMode, type ThemeMode } from '../lib/theme'
import { useToast } from './Toast'
import { RecurringManager } from './RecurringManager'
import { SyncCard } from './SyncCard'
import { CategorySelect } from './TransactionEditor'
import { CatIcon, Sheet } from './ui'

const COLORS = ['#c2397f', '#d04050', '#e08a2e', '#b5b82e', '#4caf50', '#2e9d4f', '#2b9cc4', '#3f6fd1', '#9b4dca', '#8a8a8e']
const EMOJIS = [
  // Покупки, їжа, напої
  '🛒', '🥛', '🐸', '🥦', '🍎', '🍔', '🍕', '🍣', '🥨', '🥐', '☕', '🍺', '🍷', '🛵', '🍽️',
  // Одяг, краса, здоров'я, спорт
  '👕', '🧥', '👟', '👜', '💍', '✂️', '🧴', '💄', '💊', '🏥', '🦷', '👓', '🛋️', '🧘', '🏋️', '⚽',
  // Дім, комуналка, побут
  '🏠', '🏡', '🔑', '💡', '🔥', '💧', '🌐', '🧺', '🧹', '🪴', '🔨', '🧰', '📦', '🗑️',
  // Транспорт, авто
  '🚗', '🚙', '⛽', '🔧', '🛡️', '🫧', '🅿️', '🚕', '🚌', '🚇', '🚲', '🛴', '🚆', '🎫',
  // Подорожі, відпочинок, розваги
  '✈️', '🧳', '🌴', '🏖️', '🏕️', '🏨', '🗺️', '🥥', '🎬', '▶️', '📺', '🎵', '🎧', '🎮', '📚', '🎨', '🎟️', '🎉',
  // Техніка, зв'язок, підписки
  '📱', '💻', '⌚', '📷', '🖨️', '💿', '☁️', '🤖', '🔔',
  // Сім'я, діти, тварини, навчання
  '👶', '🧸', '👨‍👩‍👦', '❤️', '🐶', '🐱', '🐾', '🎓', '✏️', '📝', '🎁', '🎂', '💐', '🐷', '🤝',
  // Фінанси, доходи, інше
  '💼', '💰', '💵', '💶', '🪙', '💳', '🏦', '📈', '📉', '💹', '💲', '🧾', '📊', '🏷️', '⚖️', '🏛️', '🔄', '⭐', '📌', '❓',
]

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

function AdvancedManager() {
  const toast = useToast()
  const { lang } = useI18n()
  const sync = useSyncState()
  const isSignedIn = syncAvailable && sync.status !== 'off' && Boolean(sync.email)

  const [selTx, setSelTx] = useState(true)
  const [txMode, setTxMode] = useState<'all' | 'period'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [selBudgets, setSelBudgets] = useState(false)
  const [selRecurring, setSelRecurring] = useState(false)
  const [selRules, setSelRules] = useState(false)
  const [selAccounts, setSelAccounts] = useState(false)
  const [selCategories, setSelCategories] = useState(false)
  const [restoreDefaults, setRestoreDefaults] = useState(true)
  const [includeCloud, setIncludeCloud] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showDelete, setShowDelete] = useState(false)

  const hasStruct = selRules || selAccounts || selCategories
  const anythingSelected = selTx || selBudgets || selRecurring || selRules || selAccounts || selCategories

  const s =
    lang === 'uk'
      ? {
          title: '🗑️ Видалення даних',
          what: 'Що стерти',
          tx: 'Транзакції',
          allTime: 'Увесь час',
          period: 'За період',
          from: 'Від',
          to: 'До',
          budgets: 'Бюджети',
          recurring: 'Автоплатежі (лише локально)',
          rules: 'Правила імпорту',
          accounts: 'Рахунки',
          categories: 'Категорії',
          restore: 'Відновити стандартні після очищення',
          leaveEmptyHint: 'Якщо зняти галочку, списки залишаться порожніми.',
          cloud: 'Також стерти у хмарі (Supabase)',
          cloudHint: 'Видалить вибрані дані прямо з вашого акаунта Supabase без заходу на сайт.',
          btn: '🗑️ Стерти вибрані дані',
          done: 'Вибрані дані стерто',
          needDates: 'Вкажіть хоча б одну дату періоду',
          confirmTitle: (items: string, cloud: boolean) =>
            `Ви впевнені, що хочете стерти:\n• ${items}\n\nДе: ${cloud ? 'локально + у хмарі (Supabase)' : 'лише локально на цьому пристрої'}\n\nЦю дію неможливо скасувати.`,
          err: (msg: string) => `Помилка очищення: ${msg}`,
        }
      : lang === 'pl'
        ? {
            title: '🗑️ Usuwanie danych',
            what: 'Co usunąć',
            tx: 'Transakcje',
            allTime: 'Cały okres',
            period: 'Zakres dat',
            from: 'Od',
            to: 'Do',
            budgets: 'Budżety',
            recurring: 'Płatności cykliczne (tylko lokalnie)',
            rules: 'Reguły importu',
            accounts: 'Konta',
            categories: 'Kategorie',
            restore: 'Przywróć domyślne po wyczyszczeniu',
            leaveEmptyHint: 'Gdy odznaczysz, listy pozostaną puste.',
            cloud: 'Usuń również w chmurze (Supabase)',
            cloudHint: 'Usuwa wybrane dane bezpośrednio z Twojego konta Supabase bez wchodzenia na stronę.',
            btn: '🗑️ Usuń wybrane dane',
            done: 'Usunięto wybrane dane',
            needDates: 'Podaj przynajmniej jedną datę zakresu',
            confirmTitle: (items: string, cloud: boolean) =>
              `Czy na pewno chcesz usunąć:\n• ${items}\n\nGdzie: ${cloud ? 'lokalnie + w chmurze (Supabase)' : 'tylko lokalnie na tym urządzeniu'}\n\nTej operacji nie można cofnąć.`,
            err: (msg: string) => `Błąd usuwania: ${msg}`,
          }
        : {
            title: '🗑️ Delete data',
            what: 'What to delete',
            tx: 'Transactions',
            allTime: 'All time',
            period: 'Date range',
            from: 'From',
            to: 'To',
            budgets: 'Budgets',
            recurring: 'Recurring payments (local only)',
            rules: 'Import rules',
            accounts: 'Accounts',
            categories: 'Categories',
            restore: 'Restore defaults after clearing',
            leaveEmptyHint: 'If unchecked, lists will remain empty.',
            cloud: 'Also delete in cloud (Supabase)',
            cloudHint: 'Deletes selected data directly from your Supabase account without opening the dashboard.',
            btn: '🗑️ Delete selected data',
            done: 'Selected data deleted',
            needDates: 'Enter at least one date for the range',
            confirmTitle: (items: string, cloud: boolean) =>
              `Are you sure you want to delete:\n• ${items}\n\nWhere: ${cloud ? 'locally + in cloud (Supabase)' : 'local device only'}\n\nThis cannot be undone.`,
            err: (msg: string) => `Failed to delete: ${msg}`,
          }

  const runClear = async () => {
    if (!anythingSelected || busy) return
    if (selTx && txMode === 'period' && !fromDate && !toDate) {
      toast(s.needDates)
      return
    }
    const items: string[] = []
    if (selTx) {
      const range = txMode === 'period' ? ` (${fromDate || '…'} – ${toDate || '…'})` : ''
      items.push(s.tx + range)
    }
    if (selBudgets) items.push(s.budgets)
    if (selRecurring) items.push(s.recurring)
    if (selRules) items.push(s.rules)
    if (selAccounts) items.push(s.accounts)
    if (selCategories) items.push(s.categories)

    const useCloud = isSignedIn && includeCloud
    if (!window.confirm(s.confirmTitle(items.join('\n• '), useCloud))) return

    setBusy(true)
    try {
      await clearSelectedData({
        transactions: selTx,
        txPeriod: selTx && txMode === 'period' ? { from: fromDate, to: toDate } : undefined,
        budgets: selBudgets,
        recurring: selRecurring,
        rules: selRules,
        accounts: selAccounts,
        categories: selCategories,
        restoreDefaults: hasStruct ? restoreDefaults : false,
        includeCloud: useCloud,
      })
      toast(s.done)
    } catch (e) {
      toast(s.err((e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <button
        type="button"
        className="day-header"
        onClick={() => setShowDelete((v) => !v)}
        style={{ width: '100%' }}
      >
        <span>{s.title}</span>
        <span className="muted">{showDelete ? '▾' : '▸'}</span>
      </button>
      {showDelete && (
        <div className="stack" style={{ marginTop: 10, gap: 0 }}>
          <p className="hint" style={{ marginBottom: 10 }}>
            {s.what}:
          </p>

          <label className="row gap center-v" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={selTx} onChange={(e) => setSelTx(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.tx}</span>
          </label>

          {selTx && (
            <div style={{ marginLeft: 24, marginBottom: 12 }}>
              <div className="segmented" style={{ marginBottom: txMode === 'period' ? 8 : 0 }}>
                <button type="button" className={txMode === 'all' ? 'active' : ''} onClick={() => setTxMode('all')}>
                  {s.allTime}
                </button>
                <button type="button" className={txMode === 'period' ? 'active' : ''} onClick={() => setTxMode('period')}>
                  {s.period}
                </button>
              </div>
              {txMode === 'period' && (
                <div className="row gap">
                  <label className="field grow">
                    <span>{s.from}</span>
                    <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                  </label>
                  <label className="field grow">
                    <span>{s.to}</span>
                    <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
                  </label>
                </div>
              )}
            </div>
          )}

          <label className="row gap center-v" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={selBudgets} onChange={(e) => setSelBudgets(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.budgets}</span>
          </label>
          <label className="row gap center-v" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={selRecurring} onChange={(e) => setSelRecurring(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.recurring}</span>
          </label>
          <label className="row gap center-v" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={selRules} onChange={(e) => setSelRules(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.rules}</span>
          </label>
          <label className="row gap center-v" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={selAccounts} onChange={(e) => setSelAccounts(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.accounts}</span>
          </label>
          <label className="row gap center-v" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={selCategories} onChange={(e) => setSelCategories(e.target.checked)} style={{ width: 'auto' }} />
            <span>{s.categories}</span>
          </label>

          {hasStruct && (
            <div style={{ marginLeft: 24, marginBottom: 12 }}>
              <label className="row gap center-v">
                <input
                  type="checkbox"
                  checked={restoreDefaults}
                  onChange={(e) => setRestoreDefaults(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                <span>{s.restore}</span>
              </label>
              {!restoreDefaults && (
                <p className="hint" style={{ marginTop: 4 }}>
                  {s.leaveEmptyHint}
                </p>
              )}
            </div>
          )}

          {isSignedIn && (
            <div style={{ marginBottom: 14, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <label className="row gap center-v">
                <input
                  type="checkbox"
                  checked={includeCloud}
                  onChange={(e) => setIncludeCloud(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                <span>{s.cloud}</span>
              </label>
              <p className="hint" style={{ marginTop: 4 }}>
                {s.cloudHint}
              </p>
            </div>
          )}

          <button className="btn danger" onClick={runClear} disabled={!anythingSelected || busy}>
            {busy ? '…' : s.btn}
          </button>
        </div>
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
  const [section, setSection] = useState<'menu' | 'categories' | 'accounts' | 'recurring' | 'data' | 'advanced'>('menu')
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [showBackup, setShowBackup] = useState(false)
  const [showAppearance, setShowAppearance] = useState(false)
  const [showLanguage, setShowLanguage] = useState(false)
  const info = useLiveQuery(async () => ({ last: await getMeta<number>('lastBackup'), count: await db.transactions.count() }), [])
  const recurringCount = useLiveQuery(() => db.recurring.count(), []) ?? 0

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
      <button
        type="button"
        className="day-header"
        onClick={() => setShowBackup((v) => !v)}
        style={{ width: '100%' }}
      >
        <span>{t.settings.backup}</span>
        <span className="muted">{showBackup ? '▾' : '▸'}</span>
      </button>
      {showBackup && (
        <div className="stack" style={{ marginTop: 10 }}>
          <p className="hint" style={{ margin: 0 }}>{t.settings.backupHint}</p>
          <p className="muted small" style={{ margin: 0 }}>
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
        </div>
      )}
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

  const appearanceCard = (
    <section className="card">
      <button
        type="button"
        className="day-header"
        onClick={() => setShowAppearance((v) => !v)}
        style={{ width: '100%' }}
      >
        <span>{t.settings.appearance}</span>
        <span className="muted">{showAppearance ? '▾' : '▸'}</span>
      </button>
      {showAppearance && (
        <div className="stack" style={{ marginTop: 10 }}>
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
          <p className="hint" style={{ margin: 0 }}>{t.settings.appearanceHint}</p>
        </div>
      )}
    </section>
  )

  const languageCard = (
    <section className="card">
      <button
        type="button"
        className="day-header"
        onClick={() => setShowLanguage((v) => !v)}
        style={{ width: '100%' }}
      >
        <span>{t.settings.language}</span>
        <span className="muted">{showLanguage ? '▾' : '▸'}</span>
      </button>
      {showLanguage && (
        <div className="stack" style={{ marginTop: 10 }}>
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
          <p className="hint" style={{ margin: 0 }}>{t.settings.languageHint}</p>
        </div>
      )}
    </section>
  )

  const swipeBack = useSwipeBack(section !== 'menu' ? () => setSection('menu') : undefined)

  if (
    section === 'categories' ||
    section === 'accounts' ||
    section === 'recurring' ||
    section === 'data' ||
    section === 'advanced'
  ) {
    return (
      <div className="screen" style={swipeBack.style} {...swipeBack.handlers}>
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
        ) : section === 'data' ? (
          <>
            <SyncCard />
            {backupCard}
          </>
        ) : (
          <>
            {appearanceCard}
            {languageCard}
            <AdvancedManager />
          </>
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
        <button className="menu-item" onClick={() => setSection('data')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '👤 Профіль і дані' : lang === 'pl' ? '👤 Profil i dane' : '👤 Profile & data'}
          </span>
          <span className="menu-item-right">
            <span className="menu-chev">›</span>
          </span>
        </button>
        <button className="menu-item" onClick={() => setSection('advanced')}>
          <span className="menu-item-title">
            {lang === 'uk' ? '⚙️ Налаштування застосунку' : lang === 'pl' ? '⚙️ Ustawienia aplikacji' : '⚙️ App settings'}
          </span>
          <span className="menu-item-right">
            <span className="menu-chev">›</span>
          </span>
        </button>
      </section>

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
