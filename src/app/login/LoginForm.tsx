'use client'

import { useSearchParams } from 'next/navigation'
import { useActionState, useState } from 'react'
import BrandHeader from '@/components/BrandHeader'
import Link from 'next/link'
import { ArrowLeft, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react'
import {
  signInWithPassword,
  signUpWithPassword,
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
  const initialIsSignUp = searchParams.get('authType') === 'signup'

  const [isSignUp, setIsSignUp] = useState(initialIsSignUp)
  const [hideBanner, setHideBanner] = useState(false)

  const [activeState, passwordAction, isPending] = useActionState(
    async (_prev: AuthActionState, formData: FormData) => {
      setHideBanner(false)
      return runServerActionSafely(
        isSignUp ? signUpWithPassword : signInWithPassword,
        formData
      )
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
          {isSignUp ? "Create Your Account" : "Welcome Back"}
        </h1>

        <p className={styles.subtitle}>
          {isSignUp
            ? "Sign up with email and password to sync reflections across devices."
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

        {/* Email & Password Form */}
        <form 
          className={styles.form}
          action={passwordAction}
        >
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

          <div className={styles.fieldWrapper}>
            <label className={styles.fieldLabel} htmlFor="password-input">
              Password
            </label>
            <input 
              id="password-input"
              type="password" 
              name="password" 
              placeholder={isSignUp ? "Create a password (min. 6 chars)" : "Enter your password"} 
              required 
              minLength={6}
              className={styles.input}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              aria-label="Password"
            />
          </div>

          <button 
            type="submit" 
            disabled={isPending}
            className={styles.submitBtn}
          >
            {isPending 
              ? (isSignUp ? "Creating Account..." : "Signing In...")
              : (isSignUp ? "Sign Up" : "Sign In")
            }
          </button>

          <div className={styles.toggleAuthMode}>
            <span>{isSignUp ? "Already have an account?" : "Don't have an account?"}</span>
            <button
              type="button"
              className={styles.toggleLinkBtn}
              onClick={() => {
                setIsSignUp(!isSignUp);
                setHideBanner(true);
              }}
            >
              {isSignUp ? "Sign In" : "Sign Up"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
