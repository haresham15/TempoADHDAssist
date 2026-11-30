'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react'
import BrandHeader from '@/components/BrandHeader'
import { createClient } from '@/lib/supabase/client'
import { formatAuthError } from '@/lib/authErrors'
import styles from './page.module.css'

type AuthView = 'signin' | 'signup' | 'forgot' | 'update-password'

interface BannerState {
  type: 'error' | 'success'
  message: string
  code?: string
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  )
}

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryMessage = searchParams.get('message')
  const queryMessageType =
    searchParams.get('type') === 'success' ||
    queryMessage?.toLowerCase().includes('check your email')
      ? 'success'
      : 'error'

  const queryMode = searchParams.get('mode')
  const initialView: AuthView =
    queryMode === 'update-password' || searchParams.get('setup') === 'password'
      ? 'update-password'
      : queryMode === 'forgot'
        ? 'forgot'
        : searchParams.get('authType') === 'signup'
          ? 'signup'
          : 'signin'

  const [view, setView] = useState<AuthView>(initialView)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isPending, setIsPending] = useState(false)
  const [isGooglePending, setIsGooglePending] = useState(false)
  const [banner, setBanner] = useState<BannerState | null>(null)
  const [hideQueryBanner, setHideQueryBanner] = useState(false)

  const switchView = (nextView: AuthView) => {
    setView(nextView)
    setBanner(null)
    setHideQueryBanner(true)
    setPassword('')
    setConfirmPassword('')
  }

  const handleGoogleSignIn = async () => {
    setBanner(null)
    setHideQueryBanner(true)
    setIsGooglePending(true)
    try {
      const supabase = createClient()
      const redirectTo = `${window.location.origin}/auth/callback`
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      })

      if (error) {
        const formatted = formatAuthError(error, 'oauth')
        setBanner({ type: 'error', message: formatted.message, code: formatted.code })
        setIsGooglePending(false)
      }
    } catch (err) {
      const formatted = formatAuthError(
        { message: err instanceof Error ? err.message : 'Could not start Google sign-in.' },
        'oauth'
      )
      setBanner({ type: 'error', message: formatted.message, code: formatted.code })
      setIsGooglePending(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    setHideQueryBanner(true)

    const supabase = createClient()
    const cleanEmail = email.trim().toLowerCase()

    if (view !== 'update-password' && (!cleanEmail || !cleanEmail.includes('@'))) {
      setBanner({
        type: 'error',
        code: 'validation_error',
        message: 'Please enter a valid email address.',
      })
      return
    }

    if (view !== 'forgot' && password.length < 6) {
      setBanner({
        type: 'error',
        code: 'validation_error',
        message: 'Password must be at least 6 characters.',
      })
      return
    }

    if ((view === 'signup' || view === 'update-password') && password !== confirmPassword) {
      setBanner({
        type: 'error',
        code: 'validation_error',
        message: 'Passwords do not match.',
      })
      return
    }

    setIsPending(true)
    try {
      if (view === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })
        if (error) {
          const formatted = formatAuthError(error, 'signin')
          setBanner({ type: 'error', message: formatted.message, code: formatted.code })
          return
        }
        router.replace('/')
        router.refresh()
        return
      }

      if (view === 'signup') {
        const redirectTo = `${window.location.origin}/auth/callback`
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
          },
        })
        if (error) {
          const formatted = formatAuthError(error, 'signup')
          setBanner({ type: 'error', message: formatted.message, code: formatted.code })
          return
        }
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setBanner({
            type: 'error',
            code: 'user_already_exists',
            message:
              'An account with this email already exists. Switch to Sign In, use "Forgot password?", or continue with Google.',
          })
          return
        }
        if (data?.session) {
          router.replace('/profile?welcome=1')
          router.refresh()
          return
        }
        setBanner({
          type: 'success',
          message: `Account created! Open the confirmation link sent to ${cleanEmail} (check spam too) to activate your account.`,
        })
        return
      }

      if (view === 'forgot') {
        // Persist recovery intent across redirect hops even if query params are stripped.
        document.cookie = 'tempo_auth_intent=recovery; path=/; max-age=1800; SameSite=Lax'
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/profile?setup=password')}`
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        })
        if (error) {
          document.cookie = 'tempo_auth_intent=; path=/; max-age=0; SameSite=Lax'
          const formatted = formatAuthError(error, 'forgot')
          setBanner({ type: 'error', message: formatted.message, code: formatted.code })
          return
        }
        setBanner({
          type: 'success',
          message: `Password setup/reset link sent to ${cleanEmail}. Click the link in your email to set your password on Tempo.`,
        })
        return
      }

      // view === 'update-password'
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        const formatted = formatAuthError(error, 'update_password')
        setBanner({ type: 'error', message: formatted.message, code: formatted.code })
        return
      }
      document.cookie = 'tempo_auth_intent=; path=/; max-age=0; SameSite=Lax'
      router.replace('/profile')
      router.refresh()
    } catch (err) {
      const formatted = formatAuthError(
        { message: err instanceof Error ? err.message : 'Unexpected authentication error.' },
        'signin'
      )
      setBanner({ type: 'error', message: formatted.message, code: formatted.code })
    } finally {
      setIsPending(false)
    }
  }

  const activeBanner: BannerState | null =
    banner || (!hideQueryBanner && queryMessage ? { type: queryMessageType, message: queryMessage } : null)

  const title =
    view === 'signup'
      ? 'Create Your Account'
      : view === 'forgot'
        ? 'Set or Reset Password'
        : view === 'update-password'
          ? 'Choose a New Password'
          : 'Welcome Back'

  const subtitle =
    view === 'signup'
      ? 'Sign up in seconds to save your sessions, username, and preferences.'
      : view === 'forgot'
        ? "Enter your email and we'll send a one-click link to set your password."
        : view === 'update-password'
          ? 'Enter and confirm your new password below.'
          : 'Sign in with Google or email and password to sync your saved sessions.'

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <BrandHeader />

      <div className={styles.backWrapper}>
        <Link href="/" className={styles.backButton}>
          <ArrowLeft size={18} />
          <span>Back to Tempo</span>
        </Link>
      </div>

      <div className={styles.card}>
        <div className={styles.iconCircle}>
          <KeyRound size={26} strokeWidth={1.8} />
        </div>

        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>

        {(view === 'signin' || view === 'signup') && (
          <div className={styles.methodTabs} role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'signin'}
              className={`${styles.tabBtn} ${view === 'signin' ? styles.activeTabBtn : ''}`}
              onClick={() => switchView('signin')}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'signup'}
              className={`${styles.tabBtn} ${view === 'signup' ? styles.activeTabBtn : ''}`}
              onClick={() => switchView('signup')}
            >
              Create Account
            </button>
          </div>
        )}

        {activeBanner && (
          <div
            className={`${styles.messageBox} ${
              activeBanner.type === 'success' ? styles.messageBoxSuccess : styles.messageBoxError
            }`}
            role={activeBanner.type === 'error' ? 'alert' : 'status'}
            aria-live={activeBanner.type === 'error' ? 'assertive' : 'polite'}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              {activeBanner.type === 'success' ? (
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: '0.15rem' }} />
              ) : (
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: '0.15rem' }} />
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <span>{activeBanner.message}</span>
                {activeBanner.type === 'error' &&
                  activeBanner.code &&
                  activeBanner.code !== 'validation_error' && (
                    <span style={{ fontSize: '0.75rem', opacity: 0.8 }}>
                      Code: {activeBanner.code}
                    </span>
                  )}
              </div>
            </div>
          </div>
        )}

        {(view === 'signin' || view === 'signup') && (
          <>
            <button
              type="button"
              className={styles.googleBtn}
              onClick={handleGoogleSignIn}
              disabled={isGooglePending || isPending}
            >
              <GoogleIcon />
              <span>{isGooglePending ? 'Redirecting to Google...' : 'Continue with Google'}</span>
            </button>

            <div className={styles.dividerRow} aria-hidden="true">
              <span className={styles.dividerLine} />
              <span>or</span>
              <span className={styles.dividerLine} />
            </div>
          </>
        )}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          {view !== 'update-password' && (
            <div className={styles.fieldWrapper}>
              <label className={styles.fieldLabel} htmlFor="email-input">
                Email Address
              </label>
              <input
                id="email-input"
                type="email"
                name="email"
                placeholder="your.email@example.com"
                required
                className={styles.input}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}

          {view !== 'forgot' && (
            <div className={styles.fieldWrapper}>
              <div className={styles.labelRow}>
                <label className={styles.fieldLabel} htmlFor="password-input">
                  {view === 'update-password' ? 'New Password' : 'Password'}
                </label>
                {view === 'signin' && (
                  <button
                    type="button"
                    className={styles.toggleLinkBtn}
                    onClick={() => switchView('forgot')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className={styles.passwordWrapper}>
                <input
                  id="password-input"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  placeholder={
                    view === 'signup' || view === 'update-password'
                      ? 'Create a password (min. 6 chars)'
                      : 'Enter your password'
                  }
                  required
                  minLength={6}
                  className={`${styles.input} ${styles.passwordInput}`}
                  autoComplete={
                    view === 'signup' || view === 'update-password'
                      ? 'new-password'
                      : 'current-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className={styles.eyeBtn}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
          )}

          {(view === 'signup' || view === 'update-password') && (
            <div className={styles.fieldWrapper}>
              <label className={styles.fieldLabel} htmlFor="confirm-password-input">
                Confirm Password
              </label>
              <input
                id="confirm-password-input"
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                placeholder="Re-enter your password"
                required
                minLength={6}
                className={styles.input}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isPending || isGooglePending}
            className={styles.submitBtn}
          >
            {isPending
              ? view === 'signup'
                ? 'Creating Account...'
                : view === 'forgot'
                  ? 'Sending Link...'
                  : view === 'update-password'
                    ? 'Saving Password...'
                    : 'Signing In...'
              : view === 'signup'
                ? 'Create Account'
                : view === 'forgot'
                  ? 'Send Password Link'
                  : view === 'update-password'
                    ? 'Save New Password'
                    : 'Sign In'}
          </button>

          {(view === 'forgot' || view === 'update-password') && (
            <div className={styles.toggleAuthMode}>
              <button
                type="button"
                className={styles.toggleLinkBtn}
                onClick={() => switchView('signin')}
              >
                Back to Sign In
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
