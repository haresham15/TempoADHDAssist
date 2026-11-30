'use client'

import { useSearchParams } from 'next/navigation'
import { useActionState, useState } from 'react'
import BrandHeader from '@/components/BrandHeader'
import Link from 'next/link'
import { ArrowLeft, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react'
import {
  signInWithPassword,
  signUpWithPassword,
  requestPasswordReset,
  updatePassword,
  type AuthActionState,
} from './actions'
import styles from './page.module.css'

const INITIAL_AUTH_STATE: AuthActionState = {
  status: 'idle',
  message: '',
}

function isNextRedirectError(err: unknown): boolean {
  return (
    err !== null &&
    typeof err === 'object' &&
    'digest' in err &&
    String((err as { digest?: string }).digest).startsWith('NEXT_REDIRECT')
  )
}

function runServerActionSafely(
  fn: (formData: FormData) => Promise<AuthActionState>,
  formData: FormData
): Promise<AuthActionState> {
  return fn(formData).catch((err: unknown) => {
    if (isNextRedirectError(err)) throw err
    console.error('[LoginForm] Auth action failed:', err)
    const raw = err instanceof Error ? err.message.trim() : ''
    return {
      status: 'error',
      code: 'client_action_error',
      message:
        raw && raw.toLowerCase() !== 'error'
          ? `Sign-in request failed: ${raw}`
          : 'Unable to reach the sign-in service. Please refresh the page and try again.',
    }
  })
}

export default function LoginForm() {
  const searchParams = useSearchParams()
  const queryMessage = searchParams.get('message')
  const queryMessageType =
    searchParams.get('type') ||
    (queryMessage?.toLowerCase().includes('check your email') ||
    queryMessage?.toLowerCase().includes('account created')
      ? 'success'
      : 'error')
  const queryMode = searchParams.get('mode')
  const initialView: 'signin' | 'signup' | 'forgot' | 'update-password' =
    queryMode === 'update-password'
      ? 'update-password'
      : queryMode === 'forgot'
        ? 'forgot'
        : searchParams.get('authType') === 'signup'
          ? 'signup'
          : 'signin'

  const [view, setView] = useState<'signin' | 'signup' | 'forgot' | 'update-password'>(initialView)
  const [hideBanner, setHideBanner] = useState(false)

  const [activeState, formAction, isPending] = useActionState(
    async (_prev: AuthActionState, formData: FormData) => {
      setHideBanner(false)
      if (view === 'signup') return runServerActionSafely(signUpWithPassword, formData)
      if (view === 'forgot') return runServerActionSafely(requestPasswordReset, formData)
      if (view === 'update-password') return runServerActionSafely(updatePassword, formData)
      return runServerActionSafely(signInWithPassword, formData)
    },
    INITIAL_AUTH_STATE
  )

  let bannerMessage = ''
  let bannerType: 'error' | 'success' = 'error'
  let bannerCode: string | undefined

  if (!hideBanner) {
    if (activeState.status !== 'idle' && activeState.message) {
      bannerMessage = activeState.message
      bannerType = activeState.status === 'success' ? 'success' : 'error'
      bannerCode = activeState.code
    } else if (queryMessage) {
      bannerMessage = queryMessage
      bannerType = queryMessageType === 'success' ? 'success' : 'error'
    }
  }

  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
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

        <h1 className={styles.title}>
          {view === 'signup'
            ? "Create Your Account"
            : view === 'forgot'
              ? "Set or Reset Password"
              : view === 'update-password'
                ? "Choose a New Password"
                : "Welcome Back"}
        </h1>

        <p className={styles.subtitle}>
          {view === 'signup'
            ? "Sign up with email and password to sync reflections across devices."
            : view === 'forgot'
              ? "Enter your email and we'll send you a link to set or reset your password."
              : view === 'update-password'
                ? "Enter a new password (at least 6 characters) for your account."
                : "Enter your email and password to sign in to your saved sessions."}
        </p>

        {/* Message / Error Notification Box (Prominent above form inputs) */}
        {bannerMessage && (
          <div 
            className={`${styles.messageBox} ${bannerType === 'success' ? styles.messageBoxSuccess : styles.messageBoxError}`} 
            role={bannerType === 'error' ? 'alert' : 'status'}
            aria-live={bannerType === 'error' ? 'assertive' : 'polite'}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
              {bannerType === 'success' ? (
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: "0.15rem" }} />
              ) : (
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "0.15rem" }} />
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                <span>{bannerMessage}</span>
                {bannerType === 'error' && bannerCode && bannerCode !== 'validation_error' && (
                  <span style={{ fontSize: "0.75rem", opacity: 0.8 }}>
                    Code: {bannerCode}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Email & Password / Reset Form */}
        <form 
          className={styles.form}
          action={formAction}
        >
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
                aria-label="Email address"
              />
            </div>
          )}

          {view !== 'forgot' && (
            <div className={styles.fieldWrapper}>
              <label className={styles.fieldLabel} htmlFor="password-input">
                {view === 'update-password' ? 'New Password' : 'Password'}
              </label>
              <input 
                id="password-input"
                type="password" 
                name="password" 
                placeholder={
                  view === 'signup' || view === 'update-password'
                    ? "Create a password (min. 6 chars)"
                    : "Enter your password"
                } 
                required 
                minLength={6}
                className={styles.input}
                autoComplete={
                  view === 'signup' || view === 'update-password'
                    ? "new-password"
                    : "current-password"
                }
                aria-label={view === 'update-password' ? 'New password' : 'Password'}
              />
            </div>
          )}

          <button 
            type="submit" 
            disabled={isPending}
            className={styles.submitBtn}
          >
            {isPending 
              ? (view === 'signup'
                  ? "Creating Account..."
                  : view === 'forgot'
                    ? "Sending Reset Link..."
                    : view === 'update-password'
                      ? "Saving Password..."
                      : "Signing In...")
              : (view === 'signup'
                  ? "Sign Up"
                  : view === 'forgot'
                    ? "Send Password Link"
                    : view === 'update-password'
                      ? "Save New Password"
                      : "Sign In")
            }
          </button>

          {view === 'signin' || view === 'signup' ? (
            <>
              <div className={styles.toggleAuthMode}>
                <span>{view === 'signup' ? "Already have an account?" : "Don't have an account?"}</span>
                <button
                  type="button"
                  className={styles.toggleLinkBtn}
                  onClick={() => {
                    setView(view === 'signup' ? 'signin' : 'signup')
                    setHideBanner(true)
                  }}
                >
                  {view === 'signup' ? "Sign In" : "Sign Up"}
                </button>
              </div>
              <div className={styles.toggleAuthMode} style={{ marginTop: '-0.25rem' }}>
                <button
                  type="button"
                  className={styles.toggleLinkBtn}
                  onClick={() => {
                    setView('forgot')
                    setHideBanner(true)
                  }}
                >
                  Forgot or need to set a password?
                </button>
              </div>
            </>
          ) : (
            <div className={styles.toggleAuthMode}>
              <button
                type="button"
                className={styles.toggleLinkBtn}
                onClick={() => {
                  setView('signin')
                  setHideBanner(true)
                }}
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
