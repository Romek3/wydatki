import type { RealtimeChannel, Session } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, ensureDefaults, getMeta, setMeta, type SyncTable } from '../db'
import { supabase } from './supabase'

/**
 * Synchronizacja Dexie (lokalnie) <-> Supabase (chmura).
 *
 * - Hooki Dexie zapisują każdą zmianę do `outbox` (tylko klucz: tabela + id).
 * - Push: dla każdego klucza z outboxa czytamy aktualny wiersz; jest -> upsert, nie ma -> tombstone (deleted=true).
 * - Pull: pobieramy wiersze zmienione po kursorze (czas serwera) i stosujemy lokalnie.
 * - Konflikt: lokalna, jeszcze niewysłana zmiana wygrywa; poza tym wygrywa ostatni zapis.
 */

export const SYNC_TABLES: SyncTable[] = ['categories', 'transactions', 'budgets', 'rules', 'accounts']
const LOCAL_TX_FIELDS = ['rawDescription', 'importKey', 'matchedRule', 'suggestedAction'] as const
const BATCH = 400

function stripLocalTxFields(row: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...row }
  for (const key of LOCAL_TX_FIELDS) delete copy[key]
  return copy
}

function mergeLocalTxFields(
  remote: Record<string, unknown>,
  local: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!local) return remote
  const merged = { ...remote }
  for (const key of LOCAL_TX_FIELDS) {
    if (merged[key] === undefined && local[key] !== undefined) {
      merged[key] = local[key]
    }
  }
  return merged
}

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error' | 'offline'
export interface SyncState {
  authReady: boolean
  status: SyncStatus
  email: string | null
  lastSync: number | null
  error: string | null
  passwordRecovery: boolean
}

let state: SyncState = { authReady: !supabase, status: 'off', email: null, lastSync: null, error: null, passwordRecovery: false }
const listeners = new Set<() => void>()
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}

// ---------- outbox / hooki ----------

/** Klucze „tabela:id” zmieniane właśnie przez pull — nie wrzucamy ich do outboxa. */
const suppressed = new Set<string>()
/** Blokada globalna podczas lokalnego czyszczenia bazy (np. wylogowanie / zmiana konta). */
let suppressAll = false
let hooksInstalled = false

const pendingOutbox = new Map<string, { table: SyncTable; id: string; ts: number }>()
let flushOutboxPromise: Promise<void> | null = null

function flushOutbox(): Promise<void> {
  if (flushOutboxPromise) return flushOutboxPromise
  flushOutboxPromise = Promise.resolve()
    .then(async () => {
      while (pendingOutbox.size > 0) {
        const batch = [...pendingOutbox.values()]
        pendingOutbox.clear()
        if (suppressAll) continue
        await Dexie.ignoreTransaction(() => db.outbox.bulkPut(batch))
        schedulePush()
      }
    })
    .catch(() => {})
    .finally(() => {
      flushOutboxPromise = null
    })
  return flushOutboxPromise
}

function queue(table: SyncTable, id: string) {
  if (suppressAll || suppressed.has(`${table}:${id}`)) return
  pendingOutbox.set(`${table}:${id}`, { table, id, ts: Date.now() })
  void flushOutbox()
}

function installHooks() {
  if (hooksInstalled) return
  hooksInstalled = true
  for (const name of SYNC_TABLES) {
    const table = db.table(name)
    table.hook('creating', function (primKey) {
      this.onsuccess = (key) => queue(name, String(key ?? primKey))
    })
    table.hook('updating', function (_mods, primKey) {
      this.onsuccess = () => queue(name, String(primKey))
    })
    table.hook('deleting', function (primKey) {
      this.onsuccess = () => queue(name, String(primKey))
    })
  }
}

/** Zaznacza wszystkie rekordy (obecne w tabelach) do wysłania — np. przy odtworzeniu kopii. */
export async function markAllDirty() {
  const ts = Date.now()
  for (const name of SYNC_TABLES) {
    const keys = (await db.table(name).toCollection().primaryKeys()) as string[]
    if (keys.length > 0) {
      await db.outbox.bulkPut(keys.map((id) => ({ table: name, id: String(id), ts })))
    }
  }
}

// ---------- push ----------

let pushPromise: Promise<void> | null = null
let pushAgain = false
let pushTimer: number | undefined

function schedulePush() {
  if (state.status === 'off' || suppressAll) return
  window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void push().catch(() => {}), 1500)
}

async function runPushOnce() {
  if (flushOutboxPromise) await flushOutboxPromise
  const uid = currentUid
  if (!supabase || !uid) return
  const items = await db.outbox.toArray()
  if (items.length === 0) return
  setState({ status: 'syncing', error: null })
  for (const name of SYNC_TABLES) {
    const mine = items.filter((i) => i.table === name)
    for (let i = 0; i < mine.length; i += BATCH) {
      if (currentUid !== uid) return
      const chunk = mine.slice(i, i + BATCH)
      const rows = await db.table(name).bulkGet(chunk.map((c) => c.id))
      const payload: { user_id: string; id: string; data: Record<string, unknown>; deleted: boolean }[] = []
      for (let idx = 0; idx < chunk.length; idx++) {
        const c = chunk[idx]
        const row = rows[idx] as Record<string, unknown> | undefined
        if (!row) {
          payload.push({ user_id: uid, id: c.id, data: { id: c.id }, deleted: true })
        } else if (name === 'transactions') {
          // Nie wysyłamy do chmury niezatwierdzonych/pominiętych wpisów ani surowych pól z PDF.
          if (row.status === 'review' || row.status === 'ignored') continue
          payload.push({ user_id: uid, id: c.id, data: stripLocalTxFields(row), deleted: false })
        } else {
          payload.push({ user_id: uid, id: c.id, data: row, deleted: false })
        }
      }
      if (payload.length > 0) {
        const { error } = await supabase.from(name).upsert(payload, { onConflict: 'user_id,id' })
        if (error) throw error
      }
      // Usuń z kolejki tylko te wpisy, które nie zmieniły się w trakcie wysyłania.
      await db.transaction('rw', db.outbox, async () => {
        for (const c of chunk) {
          const cur = await db.outbox.get([c.table, c.id])
          if (cur && cur.ts === c.ts) await db.outbox.delete([c.table, c.id])
        }
      })
    }
  }
  setState({ status: 'idle', lastSync: Date.now() })
}

async function push(): Promise<void> {
  if (!supabase || !currentUid) return
  if (pushPromise) {
    pushAgain = true
    return pushPromise
  }
  pushPromise = (async () => {
    try {
      do {
        pushAgain = false
        await runPushOnce()
      } while (pushAgain && supabase && currentUid)
    } catch (e) {
      setState({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
      throw e
    } finally {
      pushPromise = null
    }
  })()
  return pushPromise
}

// ---------- pull ----------

let pullPromise: Promise<void> | null = null
let pullTimer: number | undefined

function schedulePull(delay = 400) {
  if (state.status === 'off' || suppressAll) return
  window.clearTimeout(pullTimer)
  pullTimer = window.setTimeout(() => void pull().catch(() => {}), delay)
}

interface RemoteRow {
  id: string
  data: Record<string, unknown>
  deleted: boolean
  updated_at: string
}

async function pull(): Promise<void> {
  const uid = currentUid
  if (!supabase || !uid) return
  if (pullPromise) return pullPromise
  pullPromise = (async () => {
    try {
      if (flushOutboxPromise) await flushOutboxPromise
      setState({ status: 'syncing', error: null })
      const cursorKey = `syncCursor:${uid}`
      const initKey = `initialPullDone:${uid}`
      let totalRemoteRows = 0

      for (const name of SYNC_TABLES) {
        let cursor = (await getMeta<Record<string, string>>(cursorKey))?.[name] ?? null
        for (;;) {
          if (currentUid !== uid) return
          let q = supabase
            .from(name)
            .select('id,data,deleted,updated_at')
            .order('updated_at', { ascending: true })
            .order('id', { ascending: true })
            .limit(1000)
          if (cursor) q = q.gte('updated_at', cursor)
          const { data, error } = await q
          if (error) throw error
          const rows = (data ?? []) as RemoteRow[]
          if (rows.length === 0) break
          totalRemoteRows += rows.length
          await applyRemote(name, rows)
          const last = rows[rows.length - 1].updated_at
          const advanced = last !== cursor
          cursor = last
          const all = (await getMeta<Record<string, string>>(cursorKey)) ?? {}
          await setMeta(cursorKey, { ...all, [name]: cursor })
          if (rows.length < 1000 || !advanced) break
        }
      }

      if (!(await getMeta<boolean>(initKey))) {
        await setMeta(initKey, true)
        const isBrandNewCloud = totalRemoteRows === 0
        await ensureDefaults({ seedRules: isBrandNewCloud })
        if (flushOutboxPromise) await flushOutboxPromise
      }

      setState({ status: 'idle', lastSync: Date.now() })
    } catch (e) {
      setState({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
      throw e
    } finally {
      pullPromise = null
    }
  })()
  return pullPromise
}

async function applyRemote(name: SyncTable, rows: RemoteRow[]) {
  const dirty = new Set((await db.outbox.toArray()).filter((o) => o.table === name).map((o) => o.id))
  const toPut = rows.filter((r) => !r.deleted && !dirty.has(r.id))
  const toDelete = rows.filter((r) => r.deleted && !dirty.has(r.id)).map((r) => r.id)
  const keys = [...toPut.map((r) => `${name}:${r.id}`), ...toDelete.map((id) => `${name}:${id}`)]
  for (const k of keys) suppressed.add(k)
  try {
    const table = db.table(name)
    await db.transaction('rw', table, async () => {
      if (toPut.length) {
        if (name === 'transactions') {
          const locals = (await table.bulkGet(toPut.map((r) => r.id))) as (Record<string, unknown> | undefined)[]
          await table.bulkPut(toPut.map((r, idx) => mergeLocalTxFields(r.data, locals[idx])))
        } else {
          await table.bulkPut(toPut.map((r) => r.data))
        }
      }
      if (toDelete.length) await table.bulkDelete(toDelete)
    })
  } finally {
    for (const k of keys) suppressed.delete(k)
  }
}

// ---------- sesja, realtime, start ----------

let currentUid: string | null = null
let channel: RealtimeChannel | null = null

function stopRealtime() {
  if (channel) void supabase?.removeChannel(channel)
  channel = null
}

function startRealtime(uid: string) {
  if (!supabase) return
  stopRealtime()
  let ch = supabase.channel(`sync-${uid}`)
  for (const name of SYNC_TABLES) {
    ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: name, filter: `user_id=eq.${uid}` }, () => schedulePull(300))
  }
  channel = ch.subscribe()
}

async function onSession(session: Session | null) {
  if (!supabase) return
  if (!session) {
    currentUid = null
    stopRealtime()
    setState({ status: 'off', email: null, error: null })
    return
  }
  const uid = session.user.id
  if (uid === currentUid) return
  const prevUser = await getMeta<string>('syncUser')
  if (prevUser && prevUser !== uid) {
    const hasData = (await db.transactions.count()) > 0
    if (hasData && !window.confirm('Na tym urządzeniu są dane innego konta. Usunąć je i wczytać dane tego konta?')) {
      await supabase.auth.signOut()
      return
    }
    await wipeLocal()
  }

  const firstTime = prevUser !== uid
  if (firstTime) {
    if (flushOutboxPromise) await flushOutboxPromise
    const [txCount, budgetCount, outboxCount] = await Promise.all([
      db.transactions.count(),
      db.budgets.count(),
      db.outbox.count(),
    ])
    const hasOfflineUserData = !prevUser && (txCount > 0 || budgetCount > 0)
    if (!hasOfflineUserData && outboxCount === 0) {
      // Czyste urządzenie (lub świeżo po wylogowaniu) — usuń ewentualne rekordy startowe z `populate`,
      // żeby nie trafiły do outboxa i nie nadpisały danych z chmury (np. salda konta domyślnego).
      await wipeLocal()
    } else if (hasOfflineUserData) {
      await markAllDirty()
    }
    await db.meta.delete(`syncCursor:${uid}`)
    await db.meta.delete(`initialPullDone:${uid}`)
  }

  await setMeta('syncUser', uid)
  currentUid = uid
  setState({ status: 'syncing', email: session.user.email ?? null, error: null })
  try {
    await pull()
    await push()
  } catch {
    /* błąd widoczny w stanie; ponowimy przy następnym zdarzeniu */
  }
  startRealtime(uid)
}

async function wipeLocal() {
  window.clearTimeout(pushTimer)
  window.clearTimeout(pullTimer)
  suppressAll = true
  pendingOutbox.clear()
  suppressed.clear()
  try {
    if (flushOutboxPromise) await flushOutboxPromise
    pendingOutbox.clear()
    await db.transaction('rw', [db.categories, db.transactions, db.budgets, db.rules, db.accounts, db.outbox], async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.rules.clear(),
        db.accounts.clear(),
        db.outbox.clear(),
      ])
    })
    await db.outbox.clear()
    await db.meta.delete('rulesSeeded')
  } finally {
    pendingOutbox.clear()
    suppressAll = false
  }
}

export function syncNow() {
  void pull().then(push).catch(() => {})
}

export function initSync() {
  installHooks()
  if (!supabase) return
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      setState({ authReady: true, passwordRecovery: true })
      return
    }
    setState({ authReady: true })
    if (state.passwordRecovery) return
    // Nie wywołujemy tu zapytań bezpośrednio (zalecenie Supabase) — odraczamy.
    window.setTimeout(() => void onSession(session), 0)
  })
  const resume = () => {
    if (document.visibilityState === 'visible') syncNow()
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('online', syncNow)
  window.setInterval(() => {
    if (document.visibilityState === 'visible') syncNow()
  }, 60_000)
}

// ---------- akcje dla UI ----------

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Brak konfiguracji Supabase')
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signUp(email: string, password: string) {
  if (!supabase) throw new Error('Brak konfiguracji Supabase')
  const { data, error } = await supabase.auth.signUp({ email, password })
  if (error) throw error
  return { needsConfirm: !data.session }
}

export async function signOut(unsyncedWarningMsg?: string): Promise<boolean> {
  if (!supabase) return false
  window.clearTimeout(pushTimer)
  window.clearTimeout(pullTimer)
  if (flushOutboxPromise) await flushOutboxPromise
  try {
    await push()
  } catch {
    /* sprawdzimy poniżej, czy coś zostało w outboxie */
  }
  if (flushOutboxPromise) await flushOutboxPromise
  const unsent = await db.outbox.count()
  if (unsent > 0) {
    const msg =
      unsyncedWarningMsg ??
      `Masz niezsynchronizowane zmiany (${unsent}). Wylogowanie usunie je z tego urządzenia. Kontynuować?`
    if (!window.confirm(msg)) return false
  }
  const uid = currentUid
  currentUid = null
  stopRealtime()
  await supabase.auth.signOut()
  await wipeLocal()
  await db.meta.delete('syncUser')
  if (uid) {
    await db.meta.delete(`syncCursor:${uid}`)
    await db.meta.delete(`initialPullDone:${uid}`)
  }
  setState({ status: 'off', email: null, lastSync: null, error: null, passwordRecovery: false })
  return true
}

export async function resetPassword(email: string) {
  if (!supabase) throw new Error('Brak konfiguracji Supabase')
  const redirectTo = window.location.origin + import.meta.env.BASE_URL
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) throw error
}

export async function updatePassword(password: string) {
  if (!supabase) throw new Error('Brak konfiguracji Supabase')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  setState({ passwordRecovery: false })
  const { data } = await supabase.auth.getSession()
  if (data.session) void onSession(data.session)
}

export interface ClearDataOptions {
  transactions: boolean
  txPeriod?: { from: string; to: string }
  budgets: boolean
  recurring: boolean
  rules: boolean
  accounts: boolean
  categories: boolean
  restoreDefaults: boolean
  includeCloud: boolean
}

export async function clearSelectedData(opts: ClearDataOptions): Promise<void> {
  window.clearTimeout(pushTimer)
  window.clearTimeout(pullTimer)
  suppressAll = true
  pendingOutbox.clear()
  suppressed.clear()
  const uid = currentUid
  const syncTablesToClear: SyncTable[] = []

  try {
    if (flushOutboxPromise) await flushOutboxPromise
    pendingOutbox.clear()

    // 1. Delete from Supabase first (if requested) so a failure aborts before wiping local state.
    if (opts.includeCloud && supabase && uid) {
      if (opts.transactions) {
        if (opts.txPeriod) {
          const { from, to } = opts.txPeriod
          let q = supabase.from('transactions').delete().eq('user_id', uid)
          if (from) q = q.gte('data->>date', from)
          if (to) q = q.lte('data->>date', to)
          const { error } = await q
          if (error) throw error
        } else {
          const { error } = await supabase.from('transactions').delete().eq('user_id', uid)
          if (error) throw error
          syncTablesToClear.push('transactions')
        }
      }
      if (opts.budgets) {
        const { error } = await supabase.from('budgets').delete().eq('user_id', uid)
        if (error) throw error
        syncTablesToClear.push('budgets')
      }
      if (opts.rules) {
        const { error } = await supabase.from('rules').delete().eq('user_id', uid)
        if (error) throw error
        syncTablesToClear.push('rules')
      }
      if (opts.accounts) {
        const { error } = await supabase.from('accounts').delete().eq('user_id', uid)
        if (error) throw error
        syncTablesToClear.push('accounts')
      }
      if (opts.categories) {
        const { error } = await supabase.from('categories').delete().eq('user_id', uid)
        if (error) throw error
        syncTablesToClear.push('categories')
      }
    }

    // 2. Delete locally in IndexedDB.
    await db.transaction(
      'rw',
      [db.categories, db.transactions, db.budgets, db.rules, db.accounts, db.recurring, db.outbox, db.meta],
      async () => {
        if (opts.transactions) {
          if (opts.txPeriod) {
            const { from, to } = opts.txPeriod
            const allTx = await db.transactions.toArray()
            const ids = allTx
              .filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
              .map((t) => t.id)
            if (ids.length > 0) {
              await db.transactions.bulkDelete(ids)
              await db.outbox.bulkDelete(ids.map((id) => ['transactions', id] as [string, string]))
            }
          } else {
            await db.transactions.clear()
            await db.outbox.where('table').equals('transactions').delete()
            localStorage.removeItem('wydatki-shared-adjust')
          }
        }
        if (opts.budgets) {
          await db.budgets.clear()
          await db.outbox.where('table').equals('budgets').delete()
        }
        if (opts.recurring) {
          await db.recurring.clear()
        }
        if (opts.rules) {
          await db.rules.clear()
          await db.outbox.where('table').equals('rules').delete()
          await db.meta.delete('rulesSeeded')
        }
        if (opts.accounts) {
          await db.accounts.clear()
          await db.outbox.where('table').equals('accounts').delete()
        }
        if (opts.categories) {
          await db.categories.clear()
          await db.outbox.where('table').equals('categories').delete()
        }
        if (opts.includeCloud && uid && syncTablesToClear.length > 0) {
          const cursorKey = `syncCursor:${uid}`
          const cursors = (await getMeta<Record<string, string>>(cursorKey)) ?? {}
          for (const tbl of syncTablesToClear) delete cursors[tbl]
          await setMeta(cursorKey, cursors)
        }
      },
    )
  } finally {
    suppressAll = false
  }

  // 3. Optionally restore starter defaults (with sync hooks active so cloud gets them too if cleared).
  if (opts.restoreDefaults) {
    if (opts.categories || opts.accounts || opts.rules) {
      await ensureDefaults({ seedRules: opts.rules })
    }
  }
}

export const syncAvailable = Boolean(supabase)
