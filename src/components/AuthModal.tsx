import { useState } from 'react'
import { useAuth } from '../context/useAuth'
import { useApp } from '../context/useApp'
import { loadData } from '../lib/storage'
import { indexCounts } from '../lib/questionIndex'

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset'
type Mode = AuthMode

interface AuthModalProps {
  open: boolean
  onClose: () => void
  initialMode?: AuthMode
}

export function AuthModal({ open, onClose, initialMode = 'login' }: AuthModalProps) {
  const { login, register, requestReset, resetPassword } = useAuth()
  const { clearGuestCache, migrateGuestData } = useApp()
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [loginIdentifier, setLoginIdentifier] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const [generatedToken, setGeneratedToken] = useState('')
  const [tokenCopied, setTokenCopied] = useState(false)
  const [showRegisterHint, setShowRegisterHint] = useState(false)

  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setMode(initialMode)
      setError('')
      setInfo('')
      setShowRegisterHint(false)
    }
  }

  if (!open) return null

  const handleClose = () => {
    onClose()
    setTimeout(() => {
      setMode(initialMode)
      setLoginIdentifier('')
      setUsername('')
      setEmail('')
      setPassword('')
      setConfirmPassword('')
      setResetToken('')
      setNewPassword('')
      setError('')
      setInfo('')
      setGeneratedToken('')
      setTokenCopied(false)
      setShowRegisterHint(false)
    }, 200)
  }

  const goTo = (m: Mode) => {
    setMode(m)
    setError('')
    setInfo('')
    setShowRegisterHint(false)
    setGeneratedToken('')
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setShowRegisterHint(false)
    if (!loginIdentifier.trim()) { setError('Please enter your email or username.'); return }
    if (!password) { setError('Please enter your password.'); return }
    setLoading(true)
    // Clear any guest cache before signing in so guest data is never brought into an existing account
    clearGuestCache()
    const result = await login(loginIdentifier.trim(), password)
    setLoading(false)
    if (result.error) {
      setError(result.error)
      if (result.notFound) setShowRegisterHint(true)
    } else {
      handleClose()
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmedUsername = username.trim()
    const trimmedEmail = email.trim()
    if (!trimmedUsername) { setError('Username is required.'); return }
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(trimmedUsername)) {
      setError('Username must be 3–30 characters (letters, numbers, hyphens, underscores).')
      return
    }
    if (!trimmedEmail) { setError('Email is required.'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return }
    setLoading(true)

    // Snapshot guest progress from cache before account creation
    const guestSnapshot = loadData()

    const result = await register(trimmedUsername, trimmedEmail, password)
    if (result.error) {
      setLoading(false)
      setError(result.error)
      return
    }
    // Successfully created account & logged in!
    // Migrate guest data into the newly created account and remove from web cache:
    await migrateGuestData(guestSnapshot)
    setLoading(false)
    handleClose()
  }

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')
    setGeneratedToken('')
    setLoading(true)
    const result = await requestReset(email)
    setLoading(false)
    if (result.error) {
      setError(result.error)
    } else if (result.token) {
      setGeneratedToken(result.token)
    } else {
      setInfo('If that email is registered, a reset link has been sent. Check your inbox.')
    }
  }

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8) { setError('Password must be at least 8 characters.'); return }
    setLoading(true)
    const result = await resetPassword(resetToken.trim(), newPassword)
    setLoading(false)
    if (result.error) {
      setError(result.error)
    } else {
      setInfo('Password reset successfully!')
      setTimeout(() => goTo('login'), 1500)
    }
  }

  const copyToken = () => {
    navigator.clipboard.writeText(generatedToken)
    setTokenCopied(true)
    setTimeout(() => setTokenCopied(false), 2000)
  }

  const titles: Record<Mode, string> = {
    login: 'Sign in',
    register: 'Create account',
    forgot: 'Reset password',
    reset: 'Set new password',
  }
  const subtitles: Record<Mode, string> = {
    login: 'Access your study history, bookmarks & mistakes.',
    register: 'Create a free account to sync your progress.',
    forgot: 'Enter your email to get a password reset token.',
    reset: 'Enter your reset token and choose a new password.',
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="absolute inset-0 bg-black/45"
        onClick={handleClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-sm max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-xl no-scrollbar">
        <button
          type="button"
          onClick={handleClose}
          className="absolute right-4 top-4 grid h-7 w-7 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--color-forest-ink)] transition-colors"
          aria-label="Close"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="mb-5 flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[6px] bg-[var(--color-forest-ink)] font-mono font-bold text-xs text-[var(--color-cream-paper)]">
            aws
          </span>
          <span className="text-sm font-bold text-[var(--color-forest-ink)]">Practitioner CLF-C02</span>
        </div>

        <h2 id="auth-modal-title" className="mb-1 text-xl font-extrabold tracking-tight text-[var(--color-forest-ink)]">
          {titles[mode]}
        </h2>
        <p className="mb-5 text-xs text-[var(--muted)]">{subtitles[mode]}</p>

        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-3" noValidate>
            <Field id="auth-identifier" label="Email or Username" type="text" autoComplete="username"
              value={loginIdentifier} onChange={setLoginIdentifier} placeholder="you@example.com or username" />
            <Field id="auth-password" label="Password" type="password" autoComplete="current-password"
              value={password} onChange={setPassword} placeholder="••••••••" />

            {error && <ErrorBox msg={error} />}

            {showRegisterHint && (
              <div className="flex items-center justify-between rounded-lg bg-[var(--surface-2)] border border-[var(--border)] px-3 py-2 text-xs text-[var(--color-forest-ink)]">
                <span>Need to create a new account?</span>
                <button
                  type="button"
                  onClick={() => goTo('register')}
                  className="font-bold underline underline-offset-2 hover:text-[var(--text)] ml-2 whitespace-nowrap"
                >
                  Register here
                </button>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5 !text-sm font-bold">
              {loading ? 'Signing in…' : 'Sign in'}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs text-[var(--muted)]">
              <span>No account? <TextBtn onClick={() => goTo('register')}>Register</TextBtn></span>
              <TextBtn onClick={() => goTo('forgot')}>Forgot password?</TextBtn>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3" noValidate>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/70 p-3 text-xs space-y-1.5 text-[var(--muted)]">
              <div className="font-mono font-bold text-xs text-[var(--color-forest-ink)]">Account Features</div>
              <div className="flex items-start gap-1.5">
                <span className="font-bold text-emerald-700">✓</span>
                <span><strong>Save progress online:</strong> sync your exam scores across devices</span>
              </div>
              <div className="flex items-start gap-1.5">
                <span className="font-bold text-emerald-700">✓</span>
                <span><strong>Mistake Bank:</strong> track & drill your weak spots anytime</span>
              </div>
              <div className="flex items-start gap-1.5">
                <span className="font-bold text-emerald-700">✓</span>
                <span><strong>Browse & bookmark:</strong> quick access to all {indexCounts.total} questions</span>
              </div>
            </div>

            <Field id="reg-username" label="Username" type="text" autoComplete="username"
              value={username} onChange={setUsername} placeholder="username" />
            <Field id="reg-email" label="Email" type="email" autoComplete="email"
              value={email} onChange={setEmail} placeholder="you@example.com" />
            <Field id="reg-password" label="Password" type="password" autoComplete="new-password"
              value={password} onChange={setPassword} placeholder="Min. 8 characters" />
            <Field id="reg-confirm" label="Confirm password" type="password" autoComplete="new-password"
              value={confirmPassword} onChange={setConfirmPassword} placeholder="Repeat password" />

            {error && <ErrorBox msg={error} />}

            <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5 !text-sm font-bold">
              {loading ? 'Creating account…' : 'Create account'}
            </button>

            <p className="pt-1 text-center text-xs text-[var(--muted)]">
              Already have an account? <TextBtn onClick={() => goTo('login')}>Sign in</TextBtn>
            </p>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgotSubmit} className="space-y-3" noValidate>
            <Field id="forgot-email" label="Email" type="email" autoComplete="email"
              value={email} onChange={setEmail} placeholder="you@example.com" />

            {error && <ErrorBox msg={error} />}
            {info && <InfoBox msg={info} />}

            {/* Homelab: show the token directly (no email server needed) */}
            {generatedToken && (
              <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
                <p className="text-xs font-semibold text-[var(--color-forest-ink)]">Your reset token (copy it):</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all rounded bg-[var(--surface)]/80 px-2 py-1.5 text-xs font-mono text-[var(--color-forest-ink)] border border-[var(--border)]">
                    {generatedToken}
                  </code>
                  <button type="button" onClick={copyToken}
                    className="flex-shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors">
                    {tokenCopied ? '✓' : 'Copy'}
                  </button>
                </div>
                <button type="button" onClick={() => goTo('reset')}
                  className="w-full text-center text-xs font-semibold text-[var(--color-forest-ink)] underline underline-offset-2">
                  Use this token to reset password
                </button>
              </div>
            )}

            {!generatedToken && (
              <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5 !text-sm font-bold">
                {loading ? 'Generating token…' : 'Get reset token'}
              </button>
            )}

            <p className="pt-1 text-center text-xs text-[var(--muted)]">
              Remembered it? <TextBtn onClick={() => goTo('login')}>Back to sign in</TextBtn>
            </p>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleResetSubmit} className="space-y-3" noValidate>
            <Field id="reset-token" label="Reset token" type="text" autoComplete="off"
              value={resetToken} onChange={setResetToken} placeholder="Paste your token here" />
            <Field id="reset-password" label="New password" type="password" autoComplete="new-password"
              value={newPassword} onChange={setNewPassword} placeholder="Min. 8 characters" />

            {error && <ErrorBox msg={error} />}
            {info && <InfoBox msg={info} />}

            <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5 !text-sm font-bold">
              {loading ? 'Resetting…' : 'Reset password'}
            </button>

            <p className="pt-1 text-center text-xs text-[var(--muted)]">
              <TextBtn onClick={() => goTo('forgot')}>← Back</TextBtn>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}



function Field({ id, label, type, autoComplete, value, onChange, placeholder }: {
  id: string; label: string; type: string; autoComplete: string
  value: string; onChange: (v: string) => void; placeholder: string
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-[var(--muted)]">{label}</label>
      <input
        id={id} type={type} autoComplete={autoComplete} required
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--color-forest-ink)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/30 transition-all"
      />
    </div>
  )
}

function ErrorBox({ msg }: { msg: string }) {
  return (
    <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">{msg}</p>
  )
}

function InfoBox({ msg }: { msg: string }) {
  return (
    <p className="rounded-lg bg-[var(--good-bg)] border border-green-200 px-3 py-2 text-xs font-medium text-green-800">{msg}</p>
  )
}

function TextBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className="font-semibold text-[var(--color-forest-ink)] underline underline-offset-2 hover:text-[var(--muted)] transition-colors">
      {children}
    </button>
  )
}
