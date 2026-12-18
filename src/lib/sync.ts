import type { RealtimeChannel, Session } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, getMeta, setMeta, type SyncTable } from '../db'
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
const BATCH = 400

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
let hooksInstalled = false

function queue(table: SyncTable, id: string) {
  if (suppressed.has(`${table}:${id}`)) return
  // Poza bieżącą transakcją, żeby nie wymagać `outbox` w zakresie każdej db.transaction(...).
  Dexie.ignoreTransaction(() => {
    db.outbox
      .put({ table, id, ts: Date.now() })
      .then(() => schedulePush())
      .catch(() => {})
  })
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

/** Zaznacza wszystkie rekordy (obecne w tabelach) do wysłania — np. przy pierwszym logowaniu. */
export async function markAllDirty() {
  const ts = Date.now()
  for (const name of SYNC_TABLES) {
    const keys = (await db.table(name).toCollection().primaryKeys()) as string[]
    await db.outbox.bulkPut(keys.map((id) => ({ table: name, id: String(id), ts })))
  }
}

// ---------- push ----------

let pushing = false
let pushAgain = false
let pushTimer: number | undefined

function schedulePush() {
  if (state.status === 'off') return
  window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void push().catch(() => {}), 1500)
}

async function push() {
  const uid = currentUid
  if (!supabase || !uid) return
  if (pushing) {
    pushAgain = true
    return
  }
  pushing = true
  try {
    const items = await db.outbox.toArray()
    if (items.length === 0) return
    setState({ status: 'syncing', error: null })
    for (const name of SYNC_TABLES) {
      const mine = items.filter((i) => i.table === name)
      for (let i = 0; i < mine.length; i += BATCH) {
        const chunk = mine.slice(i, i + BATCH)
        const rows = await db.table(name).bulkGet(chunk.map((c) => c.id))
        const payload = chunk.map((c, idx) => {
          const row = rows[idx] as { id: string } | undefined
          return row
            ? { user_id: uid, id: c.id, data: row, deleted: false }
            : { user_id: uid, id: c.id, data: { id: c.id }, deleted: true }
        })
        const { error } = await supabase.from(name).upsert(payload, { onConflict: 'user_id,id' })
        if (error) throw error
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
  } catch (e) {
    setState({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
    throw e
  } finally {
    pushing = false
    if (pushAgain) {
      pushAgain = false
      schedulePush()
    }
  }
}

// ---------- pull ----------

let pulling = false
let pullTimer: number | undefined

function schedulePull(delay = 400) {
  if (state.status === 'off') return
  window.clearTimeout(pullTimer)
  pullTimer = window.setTimeout(() => void pull().catch(() => {}), delay)
}

interface RemoteRow {
  id: string
  data: Record<string, unknown>
  deleted: boolean
  updated_at: string
}

async function pull() {
  const uid = currentUid
  if (!supabase || !uid || pulling) return
  pulling = true
  try {
    setState({ status: 'syncing', error: null })
    const cursorKey = `syncCursor:${uid}`
    for (const name of SYNC_TABLES) {
      let cursor = (await getMeta<Record<string, string>>(cursorKey))?.[name] ?? null
      for (;;) {
        let q = supabase.from(name).select('id,data,deleted,updated_at').order('updated_at', { ascending: true }).limit(1000)
        if (cursor) q = q.gte('updated_at', cursor)
        const { data, error } = await q
        if (error) throw error
        const rows = (data ?? []) as RemoteRow[]
        if (rows.length === 0) break
        await applyRemote(name, rows)
        const last = rows[rows.length - 1].updated_at
        const advanced = last !== cursor
        cursor = last
        const all = (await getMeta<Record<string, string>>(cursorKey)) ?? {}
        await setMeta(cursorKey, { ...all, [name]: cursor })
        if (rows.length < 1000 || !advanced) break
      }
    }
    setState({ status: 'idle', lastSync: Date.now() })
  } catch (e) {
    setState({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
    throw e
  } finally {
    pulling = false
  }
}

async function applyRemote(name: SyncTable, rows: RemoteRow[]) {
  const dirty = new Set((await db.outbox.toArray()).filter((o) => o.table === name).map((o) => o.id))
  const toPut = rows.filter((r) => !r.deleted && !dirty.has(r.id))
  const toDelete = rows.filter((r) => r.deleted && !dirty.has(r.id)).map((r) => r.id)
  for (const r of [...toPut, ...toDelete.map((id) => ({ id }))]) suppressed.add(`${name}:${r.id}`)
  try {
    const table = db.table(name)
    await db.transaction('rw', table, async () => {
      if (toPut.length) await table.bulkPut(toPut.map((r) => r.data))
      if (toDelete.length) await table.bulkDelete(toDelete)
    })
  } finally {
    suppressed.clear()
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
  await setMeta('syncUser', uid)
  if (firstTime) await db.meta.delete(`syncCursor:${uid}`)
  currentUid = uid
  setState({ status: 'syncing', email: session.user.email ?? null, error: null })
  if (firstTime) await markAllDirty()
  try {
    await pull()
    await push()
  } catch {
    /* błąd widoczny w stanie; ponowimy przy następnym zdarzeniu */
  }
  startRealtime(uid)
}

async function wipeLocal() {
  suppressed.clear()
  await db.transaction('rw', [db.categories, db.transactions, db.budgets, db.rules, db.accounts, db.outbox], async () => {
    await Promise.all([db.categories.clear(), db.transactions.clear(), db.budgets.clear(), db.rules.clear(), db.accounts.clear(), db.outbox.clear()])
  })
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

export async function signOut() {
  if (!supabase) return
  try {
    await push()
  } catch {
    /* якщо офлайн, все одно виходимо */
  }
  currentUid = null
  stopRealtime()
  await supabase.auth.signOut()
  await wipeLocal()
  await db.meta.delete('syncUser')
  setState({ status: 'off', email: null, lastSync: null, error: null, passwordRecovery: false })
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

export const syncAvailable = Boolean(supabase)
