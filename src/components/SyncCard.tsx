import { useState, type FormEvent } from 'react'
import { resetPassword, signIn, signOut, signUp, syncAvailable, syncNow, updatePassword, useSyncState } from '../lib/sync'
import { useI18n, type Lang } from '../lib/i18n'

const T: Record<Lang, Record<string, string>> = {
  pl: {
    title: 'Synchronizacja',
    hint: 'Zaloguj się, aby dane były wspólne na telefonie i komputerze. Bez logowania aplikacja działa tylko lokalnie.',
    email: 'E-mail',
    password: 'Hasło (min. 8 znaków)',
    signIn: 'Zaloguj',
    signUp: 'Załóż konto',
    signOut: 'Wyloguj',
    syncNow: 'Synchronizuj teraz',
    loggedAs: 'Zalogowano jako',
    statusIdle: 'Zsynchronizowano',
    statusSyncing: 'Synchronizuję…',
    statusError: 'Błąd synchronizacji',
    statusOffline: 'Brak sieci — zmiany poczekają w kolejce',
    last: 'Ostatnio',
    confirm: 'Konto utworzone. Sprawdź e-mail i kliknij link potwierdzający, potem zaloguj się.',
    noConfig: 'Brak konfiguracji Supabase (.env) — synchronizacja niedostępna.',
    signOutConfirm: 'Wylogować? Dane zostaną na tym urządzeniu, ale przestaną się synchronizować.',
    forgot: 'Nie pamiętam hasła',
    resetSent: 'Wysłano link do zmiany hasła. Sprawdź e-mail.',
    newPassword: 'Nowe hasło (min. 8 znaków)',
    savePassword: 'Zapisz nowe hasło',
    passwordSaved: 'Hasło zostało zmienione.',
  },
  uk: {
    title: 'Синхронізація',
    hint: 'Увійди в акаунт, щоб дані були спільними на телефоні й комп’ютері. Без входу застосунок працює лише локально.',
    email: 'E-mail',
    password: 'Пароль (мін. 8 символів)',
    signIn: 'Увійти',
    signUp: 'Створити акаунт',
    signOut: 'Вийти',
    syncNow: 'Синхронізувати зараз',
    loggedAs: 'Увійшов як',
    statusIdle: 'Синхронізовано',
    statusSyncing: 'Синхронізую…',
    statusError: 'Помилка синхронізації',
    statusOffline: 'Немає мережі — зміни чекатимуть у черзі',
    last: 'Востаннє',
    confirm: 'Акаунт створено. Перевір пошту, натисни посилання підтвердження, потім увійди.',
    noConfig: 'Немає конфігурації Supabase (.env) — синхронізація недоступна.',
    signOutConfirm: 'Вийти? Дані залишаться на цьому пристрої, але перестануть синхронізуватися.',
    forgot: 'Забув пароль',
    resetSent: 'Надіслано лист для зміни пароля. Перевір пошту.',
    newPassword: 'Новий пароль (мін. 8 символів)',
    savePassword: 'Зберегти новий пароль',
    passwordSaved: 'Пароль змінено.',
  },
  en: {
    title: 'Sync',
    hint: 'Sign in to share your data between phone and computer. Without signing in the app works locally only.',
    email: 'Email',
    password: 'Password (min. 8 characters)',
    signIn: 'Sign in',
    signUp: 'Create account',
    signOut: 'Sign out',
    syncNow: 'Sync now',
    loggedAs: 'Signed in as',
    statusIdle: 'Up to date',
    statusSyncing: 'Syncing…',
    statusError: 'Sync error',
    statusOffline: 'Offline — changes will wait in the queue',
    last: 'Last sync',
    confirm: 'Account created. Check your email and click the confirmation link, then sign in.',
    noConfig: 'Supabase is not configured (.env) — sync unavailable.',
    signOutConfirm: 'Sign out? Data stays on this device but stops syncing.',
    forgot: 'Forgot password',
    resetSent: 'Password reset link sent. Check your email.',
    newPassword: 'New password (min. 8 characters)',
    savePassword: 'Save new password',
    passwordSaved: 'Password updated.',
  },
}

export function SyncCard() {
  const { lang, locale } = useI18n()
  const s = T[lang]
  const sync = useSyncState()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const run = async (mode: 'in' | 'up') => {
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'in') await signIn(email.trim(), password)
      else {
        const res = await signUp(email.trim(), password)
        if (res.needsConfirm) setMsg(s.confirm)
      }
      setPassword('')
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void run('in')
  }

  const onForgot = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await resetPassword(email.trim())
      setMsg(s.resetSent)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onUpdatePassword = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      await updatePassword(password)
      setPassword('')
      setMsg(s.passwordSaved)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const statusText = { off: '', idle: s.statusIdle, syncing: s.statusSyncing, error: s.statusError, offline: s.statusOffline }[sync.status]

  return (
    <section className="card">
      <h3>{s.title}</h3>
      {!syncAvailable ? (
        <p className="hint">{s.noConfig}</p>
      ) : sync.passwordRecovery ? (
        <form onSubmit={onUpdatePassword}>
          <div className="stack">
            <input
              type="password"
              autoComplete="new-password"
              placeholder={s.newPassword}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            {msg && <p className="muted small">{msg}</p>}
            <button className="btn primary" type="submit" disabled={busy || password.length < 8}>
              {s.savePassword}
            </button>
          </div>
        </form>
      ) : sync.email ? (
        <>
          <p className="hint">
            {s.loggedAs} <b>{sync.email}</b>
          </p>
          <p className="muted small">
            {statusText}
            {sync.lastSync ? ` · ${s.last}: ${new Date(sync.lastSync).toLocaleTimeString(locale)}` : ''}
            {sync.error ? ` · ${sync.error}` : ''}
          </p>
          <div className="stack">
            <button className="btn primary" onClick={syncNow} disabled={sync.status === 'syncing'}>
              {s.syncNow}
            </button>
            <button className="btn" onClick={() => window.confirm(s.signOutConfirm) && void signOut()}>
              {s.signOut}
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <p className="hint">{s.hint}</p>
          <div className="stack">
            <input type="email" autoComplete="email" placeholder={s.email} value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input
              type="password"
              autoComplete="current-password"
              placeholder={s.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            {msg && <p className="muted small">{msg}</p>}
            <button className="btn primary" type="submit" disabled={busy}>
              {s.signIn}
            </button>
            <button className="btn" type="button" disabled={busy || !email || password.length < 8} onClick={() => void run('up')}>
              {s.signUp}
            </button>
            <button className="btn" type="button" disabled={busy || !email.trim()} onClick={() => void onForgot()}>
              {s.forgot}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
