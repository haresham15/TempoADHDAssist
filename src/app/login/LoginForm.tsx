'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import BrandHeader from '@/components/BrandHeader'
import Link from 'next/link'
import { ArrowLeft, Mail, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react'
import { signInWithMagicLink, signInWithPassword, signUpWithPassword } from './actions'
import styles from './page.module.css'

export default function LoginForm() {
  const searchParams = useSearchParams()
  const message = searchParams.get('message')
  const messageType = searchParams.get('type') || (message?.toLowerCase().includes('check your email') || message?.toLowerCase().includes('account created') ? 'success' : 'error')
  const initialMode = searchParams.get('mode') === 'magic' ? 'magic' : 'password'
  const initialIsSignUp = searchParams.get('authType') === 'signup'

  const [mode, setMode] = useState<'password' | 'magic'>(initialMode)
  const [isSignUp, setIsSignUp] = useState(initialIsSignUp)
  const [loading, setLoading] = useState(false)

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
          {mode === 'password' ? (
            <KeyRound size={26} strokeWidth={1.8} />
          ) : (
            <Mail size={26} strokeWidth={1.8} />
          )}
        </div>

        <h1 className={styles.title}>
          {mode === 'password' 
            ? (isSignUp ? "Create Your Account" : "Welcome Back")
            : "Passwordless Magic Link"
          }
        </h1>

        <p className={styles.subtitle}>
          {mode === 'password'
            ? (isSignUp 
                ? "Sign up with email and password to sync reflections across devices."
                : "Enter your email and password to sign in to your saved sessions.")
            : "Enter your email address and we'll send you a secure one-click sign-in link."
          }
        </p>

        {/* Method Switcher: Password vs Magic Link */}
        <div className={styles.methodTabs} role="tablist" aria-label="Authentication method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            className={`${styles.tabBtn} ${mode === 'password' ? styles.activeTabBtn : ''}`}
            onClick={() => setMode('password')}
          >
            <KeyRound size={14} />
            <span>Password</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'magic'}
            className={`${styles.tabBtn} ${mode === 'magic' ? styles.activeTabBtn : ''}`}
            onClick={() => setMode('magic')}
          >
            <Mail size={14} />
            <span>Magic Link</span>
          </button>
        </div>

        {/* Form: Password Mode */}
        {mode === 'password' ? (
          <form 
            className={styles.form}
            action={isSignUp ? signUpWithPassword : signInWithPassword}
            onSubmit={() => setLoading(true)}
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
              disabled={loading}
              className={styles.submitBtn}
            >
              {loading 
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
                  setLoading(false);
                }}
              >
                {isSignUp ? "Sign In" : "Sign Up"}
              </button>
            </div>
          </form>
        ) : (
          /* Form: Magic Link Mode */
          <form 
            className={styles.form}
            action={signInWithMagicLink}
            onSubmit={() => setLoading(true)}
          >
            <div className={styles.fieldWrapper}>
              <label className={styles.fieldLabel} htmlFor="magic-email-input">
                Email Address
              </label>
              <input 
                id="magic-email-input"
                type="email" 
                name="email" 
                placeholder="your.email@example.com" 
                required 
                className={styles.input}
                autoComplete="email"
                aria-label="Email address"
              />
            </div>

            <button 
              type="submit" 
              disabled={loading}
              className={styles.submitBtn}
            >
              {loading ? "Sending link..." : "Send Magic Link"}
            </button>
          </form>
        )}

        {/* Message / Error Notification Box */}
        {message && (
          <div 
            className={`${styles.messageBox} ${messageType === 'success' ? styles.messageBoxSuccess : styles.messageBoxError}`} 
            role="status"
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
              {messageType === 'success' ? (
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: "0.15rem" }} />
              ) : (
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "0.15rem" }} />
              )}
              <span>{decodeURIComponent(message)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
