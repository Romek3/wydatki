import { useState, type FormEvent } from 'react'
import { useI18n, type Lang } from '../lib/i18n'
import { resetPassword, signIn, signUp, updatePassword, useSyncState } from '../lib/sync'

const T: Record<Lang, Record<string, string>> = {
  pl: {
    app: 'Wydatki domowe',
    subtitle: 'Zaloguj się, aby korzystać z aplikacji i synchronizować dane.',
    email: 'E-mail',
    password: 'Hasło (min. 8 znaków)',
    signIn: 'Zaloguj',
    signUp: 'Załóż konto',
    forgot: 'Nie pamiętam hasła',
    confirm: 'Konto utworzone. Sprawdź e-mail i kliknij link potwierdzający, potem zaloguj się.',
    resetSent: 'Wysłano link do zmiany hasła. Sprawdź e-mail.',
    recoveryTitle: 'Ustaw nowe hasło',
    recoveryHint: 'Wpisz nowe hasło do swojego konta.',
    newPassword: 'Nowe hasło (min. 8 znaków)',
    savePassword: 'Zapisz nowe hasło',
  },
  uk: {
    app: 'Wydatki domowe',
    subtitle: 'Увійди в акаунт, щоб користуватися застосунком і синхронізувати дані.',
    email: 'E-mail',
    password: 'Пароль (мін. 8 символів)',
    signIn: 'Увійти',
    signUp: 'Створити акаунт',
    forgot: 'Забув пароль',
    confirm: 'Акаунт створено. Перевір пошту, натисни посилання підтвердження, потім увійди.',
    resetSent: 'Надіслано лист для зміни пароля. Перевір пошту.',
    recoveryTitle: 'Новий пароль',
    recoveryHint: 'Введи новий пароль для свого акаунта.',
    newPassword: 'Новий пароль (мін. 8 символів)',
    savePassword: 'Зберегти новий пароль',
  },
  en: {
    app: 'Wydatki domowe',
    subtitle: 'Sign in to use the app and sync your data across devices.',
    email: 'Email',
    password: 'Password (min. 8 characters)',
    signIn: 'Sign in',
    signUp: 'Create account',
    forgot: 'Forgot password',
    confirm: 'Account created. Check your email and click the confirmation link, then sign in.',
    resetSent: 'Password reset link sent. Check your email.',
    recoveryTitle: 'Set new password',
    recoveryHint: 'Enter a new password for your account.',
    newPassword: 'New password (min. 8 characters)',
    savePassword: 'Save new password',
  },
}

export function AuthScreen() {
  const { lang, setLang } = useI18n()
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
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="app" style={{ justifyContent: 'center', minHeight: '100dvh', padding: '24px 16px' }}>
      <div style={{ maxWidth: 400, width: '100%', margin: '0 auto' }}>
        <section className="card">
          {sync.passwordRecovery ? (
            <form onSubmit={onUpdatePassword}>
              <h2>{s.recoveryTitle}</h2>
              <p className="hint">{s.recoveryHint}</p>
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
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void run('in')
              }}
            >
              <h2>{s.app}</h2>
              <p className="hint">{s.subtitle}</p>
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
        <div className="segmented" style={{ marginTop: 12 }}>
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
      </div>
    </main>
  )
}
