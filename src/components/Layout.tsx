import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { useAuth } from '../context/useAuth'
import { useApp } from '../context/useApp'
import { AuthModal } from './AuthModal'
import { LazyBoundary } from './LazyBoundary'
import { useVisitorTracker } from '../lib/visitorTracker'

// Public nav (always visible)
const NAV_PUBLIC: { to: string; key: DictKey; end?: boolean }[] = [
  { to: '/', key: 'nav.dashboard', end: true },
  { to: '/practice', key: 'nav.practice' },
  { to: '/exam', key: 'nav.exam' },
  { to: '/flashcards', key: 'nav.flashcards' },
  { to: '/weakness', key: 'nav.weakness' },
  { to: '/compare', key: 'nav.compare' },
]

// Auth-gated nav (only when logged in): secondary links live in the user dropdown
const NAV_AUTH: { to: string; key: DictKey }[] = [
  { to: '/browse', key: 'nav.browse' },
]

function NavSearchBar() {
  const { t } = useT()
  const navigate = useNavigate()
  const [term, setTerm] = useState('')

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (term.trim()) {
      navigate(`/browse?q=${encodeURIComponent(term.trim())}`)
    } else {
      navigate('/browse')
    }
  }

  return (
    <form onSubmit={handleSearch} className="relative hidden xl:block" role="search">
      <label htmlFor="nav-global-search" className="sr-only">
        {t('common.search')}
      </label>
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
          />
        </svg>
        <input
          id="nav-global-search"
          type="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Search..."
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="h-9 w-28 xl:w-36 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] pl-8 pr-2.5 text-sm text-[var(--color-forest-ink)] placeholder:text-[var(--muted)] transition-all focus:w-44 focus:bg-[var(--surface)] focus:border-[var(--color-forest-ink)] focus:outline-none"
        />
      </div>
    </form>
  )
}

export function Layout() {
  useVisitorTracker()
  const { t } = useT()
  const { user } = useAuth()
  const { handleLogout } = useApp()
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: 'login' | 'register' }>({ open: false, mode: 'login' })
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const closeMenu = () => setMenuOpen(false)

  // Burger menu: Escape closes it and returns focus to the button.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      burgerRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  // Close user dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [userMenuOpen])

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--color-forest-ink)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-[var(--color-forest-ink)] focus:px-3 focus:py-2 focus:text-[var(--color-cream-paper)] focus:font-bold"
      >
        {t('app.skipToContent')}
      </a>

      <header className="sticky top-0 z-30 w-full border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-[1280px] px-3 py-2 sm:px-6">
          <div className="flex min-h-11 items-center justify-between gap-2 sm:gap-3">
            <NavLink to="/" className="flex items-center gap-2 no-underline shrink-0" style={{ color: 'inherit' }}>
              <span
                className="grid h-8 w-8 place-items-center rounded-[6px] bg-[var(--color-forest-ink)] font-mono text-xs font-bold text-[var(--color-cream-paper)]"
                aria-hidden="true"
              >
                aws
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-base font-bold text-[var(--color-forest-ink)]">
                  Practitioner
                </span>
                <span className="chip hidden sm:inline-flex !px-1.5 !py-0 !text-xs font-mono">
                  CLF-C02
                </span>
              </span>
            </NavLink>

            <nav aria-label={t('nav.menu')} className="hidden lg:flex items-center gap-0.5 xl:gap-1 shrink min-w-0">
              {NAV_PUBLIC.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  {t(n.key)}
                </NavLink>
              ))}
              {user && NAV_AUTH.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  {t(n.key)}
                </NavLink>
              ))}
              {user?.role === 'admin' && (
                <>
                  <NavLink
                    to="/dev"
                    end
                    className={({ isActive }) =>
                      `nav-link border-[var(--border)] ${
                        isActive ? "active" : ""
                      }`
                    }
                  >
                    <span>{t('nav.devDashboard')}</span>
                  </NavLink>
                  <NavLink
                    to="/dev/review"
                    className={({ isActive }) =>
                      `nav-link border-[var(--border)] ${
                        isActive ? "active" : ""
                      }`
                    }
                  >
                    <span>{t('nav.devReview')}</span>
                  </NavLink>
                </>
              )}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <NavSearchBar />
              <NavLink
                to="/browse"
                aria-label="Search questions"
                className="hidden h-11 w-11 place-items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--color-forest-ink)] lg:grid xl:hidden hover:border-[var(--color-forest-ink)]"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                </svg>
              </NavLink>
              {user ? (
                <div className="relative" ref={userMenuRef}>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((o) => !o)}
                    aria-expanded={userMenuOpen}
                    aria-label="User menu"
                    className="flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] py-1 pl-1.5 pr-2.5 text-sm font-semibold text-[var(--color-forest-ink)] hover:border-[var(--color-forest-ink)] transition-all"
                  >
                    <span className="grid h-5 w-5 sm:h-6 sm:w-6 place-items-center rounded-full bg-[var(--color-forest-ink)] text-xs font-bold text-[var(--color-cream-paper)]">
                      {(user.username ? user.username[0] : user.email[0]).toUpperCase()}
                    </span>
                    <span className="hidden sm:inline-block max-w-[85px] lg:max-w-[120px] truncate text-xs">
                      {user.username || user.email.split('@')[0]}
                    </span>
                    {user.role === 'admin' && (
                      <span className="rounded bg-amber-100 border border-amber-300 px-1 py-0.2 text-xs font-mono font-bold text-amber-900">
                        ADMIN
                      </span>
                    )}
                    <svg
                      className={`h-3 w-3 text-[var(--muted)] transition-transform ${userMenuOpen ? 'rotate-180' : ''}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {userMenuOpen && (
                    <div
                      className="absolute right-0 top-full mt-2 w-[min(16rem,calc(100vw-1.5rem))] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-float)] z-50"
                    >
                      <div className="rounded-lg bg-[var(--surface-2)] border border-[var(--border)]/50 p-2.5 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--color-forest-ink)] font-mono font-bold text-xs text-[var(--color-cream-paper)]">
                            {(user.username ? user.username[0] : user.email[0]).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-[var(--color-forest-ink)]">
                              {user.username ? `@${user.username}` : user.email.split('@')[0]}
                            </div>
                            <div className="truncate text-xs text-[var(--muted)]">
                              {user.email}
                            </div>
                            {user.role === 'admin' && (
                              <div className="text-xs font-semibold text-amber-900">Administrator</div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        {user.role === 'admin' && (
                          <>
                            <NavLink
                              to="/dev"
                              end
                              onClick={() => setUserMenuOpen(false)}
                              className="flex min-h-11 items-center justify-between rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors no-underline"
                            >
                              <span>Dev Dashboard</span>
                              <span className="rounded bg-amber-100 border border-amber-300 px-1 text-xs font-mono font-bold text-amber-900">
                                ADMIN
                              </span>
                            </NavLink>
                            <NavLink
                              to="/dev/review"
                              onClick={() => setUserMenuOpen(false)}
                              className="flex min-h-11 items-center justify-between rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors no-underline"
                            >
                              <span>Questions Review</span>
                              <span className="rounded bg-amber-100 border border-amber-300 px-1 text-xs font-mono font-bold text-amber-900">
                                DEV
                              </span>
                            </NavLink>
                          </>
                        )}

                        <NavLink
                          to="/settings"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors no-underline"
                        >
                          <span>Settings</span>
                        </NavLink>

                        <NavLink
                          to="/history"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors no-underline"
                        >
                          <span>Exam History</span>
                        </NavLink>

                        <NavLink
                          to="/mistakes"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--color-forest-ink)] hover:bg-[var(--surface-2)] transition-colors no-underline"
                        >
                          <span>Mistake Bank</span>
                        </NavLink>
                      </div>

                      <div className="my-1.5 border-t border-[var(--border)]/40" />

                      <button
                        type="button"
                        onClick={async () => {
                          setUserMenuOpen(false)
                          await handleLogout()
                        }}
                        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-[var(--bad-text)] hover:bg-[var(--bad-bg)] transition-colors"
                      >
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <NavLink
                    to="/settings"
                    aria-label="Settings"
                    title="Settings & Themes"
                    className="hidden lg:grid h-11 w-11 place-items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--color-forest-ink)] hover:border-[var(--color-forest-ink)] transition-colors"
                  >
                    <svg className="h-4 w-4 opacity-75" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => setAuthModal({ open: true, mode: 'login' })}
                    className="btn-outline !px-3.5 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    Sign In
                  </button>
                </div>
              )}
              <button
                ref={burgerRef}
                type="button"
                className="grid h-11 w-11 place-items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--color-forest-ink)] hover:border-[var(--color-forest-ink)] lg:hidden"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                onClick={() => setMenuOpen((o) => !o)}
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  {menuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {menuOpen && (
            <nav id="mobile-menu" aria-label={t('nav.menu')} className="mt-2 border-t border-[var(--border)] pb-2 pt-2 lg:hidden">
              <ul className="grid list-none gap-1 p-0 sm:grid-cols-2">
                {NAV_PUBLIC.map((n) => (
                  <li key={n.to}>
                    <NavLink to={n.to} end={n.end} onClick={closeMenu} className={({ isActive }) => `nav-link !flex w-full !min-h-11 ${isActive ? 'active' : ''}`}>
                      {t(n.key)}
                    </NavLink>
                  </li>
                ))}
                {user && NAV_AUTH.map((n) => (
                  <li key={n.to}>
                    <NavLink to={n.to} onClick={closeMenu} className={({ isActive }) => `nav-link !flex w-full !min-h-11 ${isActive ? 'active' : ''}`}>
                      {t(n.key)}
                    </NavLink>
                  </li>
                ))}
                {!user && (
                  <li>
                    <NavLink to="/settings" onClick={closeMenu} className={({ isActive }) => `nav-link !flex w-full !min-h-11 ${isActive ? 'active' : ''}`}>
                      {t('nav.settings')}
                    </NavLink>
                  </li>
                )}
                {user?.role === 'admin' && (
                  <>
                    <li>
                      <NavLink to="/dev" end onClick={closeMenu} className={({ isActive }) => `nav-link !flex w-full !min-h-11 ${isActive ? 'active' : ''}`}>
                        {t('nav.devDashboard')}
                      </NavLink>
                    </li>
                    <li>
                      <NavLink to="/dev/review" onClick={closeMenu} className={({ isActive }) => `nav-link !flex w-full !min-h-11 ${isActive ? 'active' : ''}`}>
                        {t('nav.devReview')}
                      </NavLink>
                    </li>
                  </>
                )}
              </ul>
            </nav>
          )}
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 px-3 py-4 sm:px-6 sm:py-8">
        <LazyBoundary>
          <Outlet />
        </LazyBoundary>
      </main>

      <AuthModal
        open={authModal.open}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        initialMode={authModal.mode}
      />

      <footer className="mt-auto border-t-[1.5px] border-[var(--border)] bg-[var(--surface)]/80">
        <div className="mx-auto flex max-w-[1280px] flex-col sm:flex-row items-center justify-between gap-3 px-4 py-4 sm:py-5 sm:px-6 text-xs text-[var(--muted)] text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2">
            <span className="font-bold text-[var(--color-forest-ink)]">AWS Certified Cloud Practitioner (CLF-C02)</span>
            <span className="hidden sm:inline">·</span>
            <span>Exam practice and review</span>
            <span className="hidden sm:inline">·</span>
            <span>
              Made by <strong className="font-bold text-[var(--color-forest-ink)]">raphonkzy</strong>
            </span>
          </div>
          <div className="max-w-xl text-center sm:text-right">{t('app.disclaimer')}</div>
        </div>
      </footer>
    </div>
  )
}
