import { useState } from 'react'
import { useI18n, type Lang } from '../lib/i18n'
import { signOut, syncAvailable, syncNow, useSyncState } from '../lib/sync'

const T: Record<Lang, Record<string, string>> = {
  pl: {
    title: 'Profil i synchronizacja',
    signOut: 'Wyloguj',
    syncNow: 'Synchronizuj teraz',
    loggedAs: 'Zalogowano jako',
    statusIdle: 'Zsynchronizowano',
    statusSyncing: 'Synchronizuję…',
    statusError: 'Błąd synchronizacji',
    statusOffline: 'Brak sieci — zmiany poczekają w kolejce',
    last: 'Ostatnio',
    noConfig: 'Brak konfiguracji Supabase (.env) — synchronizacja niedostępna.',
    signOutConfirm: 'Wylogować? Lokalne dane zostaną usunięte z tego urządzenia (zostaną w chmurze).',
    unsyncedConfirm: 'Nie udało się wysłać wszystkich zmian do chmury. Wylogowanie bez internetu spowoduje ich utratę. Wylogować mimo to?',
  },
  uk: {
    title: 'Профіль і синхронізація',
    signOut: 'Вийти',
    syncNow: 'Синхронізувати зараз',
    loggedAs: 'Увійшов як',
    statusIdle: 'Синхронізовано',
    statusSyncing: 'Синхронізую…',
    statusError: 'Помилка синхронізації',
    statusOffline: 'Немає мережі — зміни чекатимуть у черзі',
    last: 'Востаннє',
    noConfig: 'Немає конфігурації Supabase (.env) — синхронізація недоступна.',
    signOutConfirm: 'Вийти? Локальні дані будуть видалені з цього пристрою (вони залишаться в хмарі).',
    unsyncedConfirm: 'Не всі зміни вдалося відправити в хмару. Вихід зараз призведе до їх втрати. Все одно вийти?',
  },
  en: {
    title: 'Profile & Sync',
    signOut: 'Sign out',
    syncNow: 'Sync now',
    loggedAs: 'Signed in as',
    statusIdle: 'Up to date',
    statusSyncing: 'Syncing…',
    statusError: 'Sync error',
    statusOffline: 'Offline — changes will wait in the queue',
    last: 'Last sync',
    noConfig: 'Supabase is not configured (.env) — sync unavailable.',
    signOutConfirm: 'Sign out? Local data will be removed from this device (it stays in the cloud).',
    unsyncedConfirm: 'Not all changes could be uploaded to the cloud. Signing out now will lose them. Sign out anyway?',
  },
}

export function SyncCard() {
  const { lang, locale } = useI18n()
  const s = T[lang]
  const sync = useSyncState()
  const [open, setOpen] = useState(false)

  const statusText = { off: '', idle: s.statusIdle, syncing: s.statusSyncing, error: s.statusError, offline: s.statusOffline }[sync.status]

  return (
    <section className="card">
      <button
        type="button"
        className="day-header"
        onClick={() => setOpen((v) => !v)}
        style={{ width: '100%' }}
      >
        <span>{s.title}</span>
        <span className="muted">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="stack" style={{ marginTop: 10 }}>
          {!syncAvailable ? (
            <p className="hint" style={{ margin: 0 }}>{s.noConfig}</p>
          ) : (
            <>
              <p className="hint" style={{ margin: 0 }}>
                {s.loggedAs} <b>{sync.email}</b>
              </p>
              <p className="muted small" style={{ margin: 0 }}>
                {statusText}
                {sync.lastSync ? ` · ${s.last}: ${new Date(sync.lastSync).toLocaleTimeString(locale)}` : ''}
                {sync.error ? ` · ${sync.error}` : ''}
              </p>
              <div className="stack">
                <button className="btn primary" onClick={syncNow} disabled={sync.status === 'syncing'}>
                  {s.syncNow}
                </button>
                <button className="btn" onClick={() => window.confirm(s.signOutConfirm) && void signOut(s.unsyncedConfirm)}>
                  {s.signOut}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
