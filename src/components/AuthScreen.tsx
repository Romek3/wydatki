import { useState, type FormEvent } from 'react'
import { useI18n, type Lang } from '../lib/i18n'
import { resetPassword, signIn, signUp, updatePassword, useSyncState } from '../lib/sync'

const T: Record<Lang, Record<string, string>> = {
  pl: {
    app: 'Wydatki domowe',
    subtitle: 'Zaloguj się, aby synchronizować swoje finanse.',
    email: 'E-mail',
    password: 'Hasło (min. 8 znaków)',
    signIn: 'Zaloguj',
    signUp: 'Załóż konto',
    forgot: 'Nie pamiętam hasła?',
    confirm: 'Konto utworzone. Sprawdź e-mail i kliknij link potwierdzający, potem zaloguj się.',
    resetSent: 'Wysłano link do zmiany hasła. Sprawdź e-mail.',
    recoveryTitle: 'Ustaw nowe hasło',
    recoveryHint: 'Wpisz nowe hasło do swojego konta.',
    newPassword: 'Nowe hasło (min. 8 znaków)',
    savePassword: 'Zapisz nowe hasło',
  },
  uk: {
    app: 'Wydatki domowe',
    subtitle: 'Увійди, щоб синхронізувати свої фінанси.',
    email: 'E-mail',
    password: 'Пароль (мін. 8 символів)',
    signIn: 'Увійти',
    signUp: 'Створити акаунт',
    forgot: 'Забув пароль?',
    confirm: 'Акаунт створено. Перевір пошту, натисни посилання підтвердження, потім увійди.',
    resetSent: 'Надіслано лист для зміни пароля. Перевір пошту.',
    recoveryTitle: 'Новий пароль',
    recoveryHint: 'Введи новий пароль для свого акаунта.',
    newPassword: 'Новий пароль (мін. 8 символів)',
    savePassword: 'Зберегти новий пароль',
  },
  en: {
    app: 'Wydatki domowe',
    subtitle: 'Sign in to sync your finances.',
    email: 'Email',
    password: 'Password (min. 8 characters)',
    signIn: 'Sign in',
    signUp: 'Create account',
    forgot: 'Forgot password?',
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
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'in') await signIn(email.trim(), password)
      else {
        const res = await signUp(email.trim(), password)
        if (res.needsConfirm) setMsg(s.confirm)
      }
      setPassword('')
    } catch (err) {
      setMsg((err as Error).message)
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
    } catch (err) {
      setMsg((err as Error).message)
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
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-screen">
      <div className="auth-glow" aria-hidden="true" />
      <div className="auth-wrap">
        <section className="auth-card">
          {sync.passwordRecovery ? (
            <form onSubmit={onUpdatePassword}>
              <h2 className="auth-title">{s.recoveryTitle}</h2>
              <p className="auth-sub">{s.recoveryHint}</p>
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
            <form onSubmit={onSubmit}>
              <h2 className="auth-title">{s.app}</h2>
              <p className="auth-sub">{s.subtitle}</p>
              <div className="segmented" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={mode === 'in' ? 'active' : ''}
                  onClick={() => {
                    setMode('in')
                    setMsg(null)
                  }}
                >
                  {s.signIn}
                </button>
                <button
                  type="button"
                  className={mode === 'up' ? 'active' : ''}
                  onClick={() => {
                    setMode('up')
                    setMsg(null)
                  }}
                >
                  {s.signUp}
                </button>
              </div>
              <div className="stack">
                <input type="email" autoComplete="email" placeholder={s.email} value={email} onChange={(e) => setEmail(e.target.value)} required />
                <input
                  type="password"
                  autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                  placeholder={s.password}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
                {msg && <p className="muted small">{msg}</p>}
                <button className="btn primary" type="submit" disabled={busy || (mode === 'up' && password.length < 8)}>
                  {mode === 'in' ? s.signIn : s.signUp}
                </button>
              </div>
              {mode === 'in' && (
                <button className="auth-link" type="button" disabled={busy || !email.trim()} onClick={() => void onForgot()}>
                  {s.forgot}
                </button>
              )}
            </form>
          )}
        </section>

        <div className="segmented auth-lang">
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
