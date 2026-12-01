import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db, getMeta, type Category, type Kind } from '../db'
import { exportBackup, exportCSV, readBackup, restoreBackup } from '../lib/backup'
import { useCategories } from '../lib/categories'
import { newId } from '../lib/format'
import { getThemeMode, setThemeMode, type ThemeMode } from '../lib/theme'
import { useToast } from './Toast'
import { CategorySelect } from './TransactionEditor'
import { CatIcon, Sheet } from './ui'

const COLORS = ['#c2397f', '#d04050', '#e08a2e', '#b5b82e', '#4caf50', '#2e9d4f', '#2b9cc4', '#3f6fd1', '#9b4dca', '#8a8a8e']
const EMOJIS = ['🛒', '🍔', '☕', '🏠', '💡', '🚗', '⛽', '🚌', '✈️', '🏖️', '💊', '🐶', '👶', '🎁', '🎓', '📱', '💻', '🎮', '🎬', '📚', '🏋️', '✂️', '👕', '💳', '💰', '⭐']

type Draft = Omit<Category, 'id' | 'order'> & { id?: string; order?: number }

function CategoryEditor({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const toast = useToast()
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
    toast(isNew ? 'Dodano kategorię' : 'Zapisano kategorię')
    onClose()
  }

  const remove = async () => {
    if (!draft.id) return
    if (children.length > 0) {
      window.alert('Ta grupa ma podkategorie. Najpierw je usuń lub przenieś do innej grupy.')
      return
    }
    if (txCount > 0 && !moveTo) {
      window.alert(`Wybierz, dokąd przenieść ${txCount} transakcji z tej kategorii.`)
      return
    }
    if (!window.confirm(`Usunąć kategorię „${draft.name}”?`)) return
    await db.transaction('rw', [db.categories, db.transactions, db.budgets], async () => {
      if (txCount > 0) await db.transactions.where('categoryId').equals(draft.id!).modify({ categoryId: moveTo })
      await db.budgets.where('categoryId').equals(draft.id!).delete()
      await db.categories.delete(draft.id!)
    })
    toast('Usunięto kategorię')
    onClose()
  }

  return (
    <Sheet title={isNew ? 'Nowa kategoria' : 'Edytuj kategorię'} onClose={onClose}>
      <div className="row gap center-v">
        <CatIcon cat={d} size={56} />
        <label className="field grow">
          <span>Nazwa</span>
          <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus={isNew} />
        </label>
      </div>
      <label className="field">
        <span>Ikona (emoji)</span>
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
        <span>Grupa nadrzędna</span>
        <select value={d.parentId ?? ''} onChange={(e) => setD({ ...d, parentId: e.target.value || null })} disabled={children.length > 0}>
          <option value="">— brak (kategoria główna) —</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.icon} {p.name}
            </option>
          ))}
        </select>
      </label>

      {!isNew && txCount > 0 && (
        <label className="field">
          <span>Przy usuwaniu: przenieś {txCount} transakcji do</span>
          <CategorySelect kind={d.kind} value={moveTo} onChange={setMoveTo} exclude={draft.id} />
        </label>
      )}

      <div className="row gap">
        {!isNew && (
          <button className="btn danger" onClick={remove}>
            Usuń
          </button>
        )}
        <button className="btn primary grow" onClick={save} disabled={!d.name.trim()}>
          Zapisz
        </button>
      </div>
    </Sheet>
  )
}

function CategoryManager() {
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
      <button className="icon-btn small" onClick={() => move(c, -1)} aria-label="W górę">
        ↑
      </button>
      <button className="icon-btn small" onClick={() => move(c, 1)} aria-label="W dół">
        ↓
      </button>
    </div>
  )

  return (
    <section className="card">
      <h3>Kategorie</h3>
      <div className="segmented">
        <button className={kind === 'expense' ? 'active' : ''} onClick={() => setKind('expense')}>
          Wydatki
        </button>
        <button className={kind === 'income' ? 'active' : ''} onClick={() => setKind('income')}>
          Przychody
        </button>
      </div>
      {tree(kind).map((g) => (
        <div key={g.id}>
          {row(g, false)}
          {g.children.map((c) => row(c, true))}
        </div>
      ))}
      <button className="btn" onClick={() => setEditing({ name: '', icon: '⭐', color: COLORS[7], parentId: null, kind })}>
        + Nowa kategoria
      </button>
      {editing && <CategoryEditor draft={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

export function SettingsScreen() {
  const toast = useToast()
  const { list } = useCategories()
  const fileRef = useRef<HTMLInputElement>(null)
  const [section, setSection] = useState<'menu' | 'categories'>('menu')
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const info = useLiveQuery(async () => ({ last: await getMeta<number>('lastBackup'), count: await db.transactions.count() }), [])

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
      const when = new Date(data.exportedAt).toLocaleString('pl-PL')
      if (!window.confirm(`Przywrócić kopię z ${when}? (${data.transactions.length} transakcji)\n\nObecne dane na tym urządzeniu zostaną zastąpione.`)) return
      await restoreBackup(data)
      toast('Przywrócono kopię')
    } catch (e) {
      window.alert(`Nie udało się wczytać kopii: ${(e as Error).message}`)
    }
  }

  if (section === 'categories') {
    return (
      <div className="screen">
        <div className="sub-header">
          <button className="back-btn" onClick={() => setSection('menu')}>
            ‹ Ustawienia
          </button>
        </div>
        <CategoryManager />
      </div>
    )
  }

  return (
    <div className="screen">
      <section className="card">
        <button className="menu-item" onClick={() => setSection('categories')}>
          <span className="menu-item-title">🗂️ Kategorie</span>
          <span className="menu-item-right">
            <span>{list.length}</span>
            <span className="menu-chev">›</span>
          </span>
        </button>
      </section>

      <section className="card">
        <h3>Wygląd</h3>
        <div className="segmented">
          {(
            [
              ['auto', 'Auto'],
              ['light', 'Jasny'],
              ['dark', 'Ciemny'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={theme === id ? 'active' : ''} onClick={() => changeTheme(id)}>
              {label}
            </button>
          ))}
        </div>
        <p className="hint">W trybie Auto motyw zmienia się automatycznie wraz z ustawieniem systemu (iOS / macOS).</p>
      </section>

      <section className="card">
        <h3>Kopia zapasowa</h3>
        <p className="hint">
          Dane są zapisane tylko na tym urządzeniu. Na iPhonie wybierz „Zachowaj w Plikach” → iCloud Drive. Przywrócisz kopię z tego samego pliku, także na
          innym urządzeniu.
        </p>
        <p className="muted small">
          Ostatnia kopia: {info?.last ? new Date(info.last).toLocaleString('pl-PL') : 'nigdy'} · transakcji: {info?.count ?? 0}
        </p>
        <div className="stack">
          <button className="btn primary" onClick={() => exportBackup().then((ok) => ok && toast('Kopia zapisana')).catch((e) => window.alert(e.message))}>
            Zapisz kopię zapasową
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Przywróć z pliku…
          </button>
          <button className="btn" onClick={() => exportCSV().catch((e) => window.alert(e.message))}>
            Eksportuj transakcje do CSV (Numbers)
          </button>
        </div>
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

      <section className="card">
        <h3>O aplikacji</h3>
        <p className="muted small">
          Wydatki domowe v0.1 · Pamięć trwała: {persisted === null ? 'nieznana' : persisted ? 'tak' : 'nie (zainstaluj na ekranie początkowym)'}
        </p>
      </section>
    </div>
  )
}
