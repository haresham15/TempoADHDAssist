'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'

export type AuthActionState = {
  status: 'idle' | 'error' | 'success'
  message: string
  code?: string
}

function getSupabaseConfigError(): AuthActionState | null {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('[auth] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
    return {
      status: 'error',
      code: 'missing_config',
      message: 'Authentication service is not configured for this deployment environment.',
    }
  }
  return null
}

function formatAuthError(
  error: { message?: string; code?: string; status?: number },
  flow: 'signin' | 'signup'
): AuthActionState {
  const rawMessage = (error.message || '').trim()
  const lower = rawMessage.toLowerCase()
  const code = error.code || (error.status ? `http_${error.status}` : 'auth_error')

  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return {
      status: 'error',
      code,
      message:
        'Email or password did not match. Double-check your credentials, use Forgot / Set Password below, or create a new account with Sign Up.',
    }
  }

  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return {
      status: 'error',
      code,
      message:
        'Your email address has not been confirmed yet. Check your inbox (and spam folder) for the confirmation link.',
    }
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    error.status === 429 ||
    lower.includes('rate limit')
  ) {
    return {
      status: 'error',
      code,
      message:
        flow === 'signup'
          ? 'Too many sign-up emails were requested recently. Please wait a minute and try again.'
          : 'Too many sign-in attempts right now. Please wait a minute and try again.',
    }
  }

  if (code === 'user_already_exists' || lower.includes('already registered')) {
    return {
      status: 'error',
      code,
      message:
        'An account with this email already exists. Switch to Sign In with your password.',
    }
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    error.status === 502 ||
    error.status === 503 ||
    error.status === 504
  ) {
    return {
      status: 'error',
      code,
      message: 'Unable to reach the authentication server right now. Please try again in a moment.',
    }
  }

  return {
    status: 'error',
    code,
    message:
      rawMessage && rawMessage.toLowerCase() !== 'error'
        ? rawMessage
        : `Authentication failed (${code}). Please check your details and try again.`,
  }
}

async function getRedirectTarget() {
  const headerList = await headers()
  const host = headerList.get('x-forwarded-host') || headerList.get('host') || 'localhost:3000'
  const proto = headerList.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || `${proto}://${host}`
  return `${siteUrl.replace(/\/$/, '')}/auth/callback`
}

// Backwards-compatible default
export async function login(formData: FormData): Promise<AuthActionState> {
  return signInWithPassword(formData)
}

/**
 * Sign In with Email & Password
 */
export async function signInWithPassword(
  formData: FormData
): Promise<AuthActionState> {
  const configError = getSupabaseConfigError()
  if (configError) return configError

  const rawEmail = formData.get('email')
  const rawPassword = formData.get('password')
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''
  const password = typeof rawPassword === 'string' ? rawPassword : ''

  if (!email || !email.includes('@')) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'Please enter a valid email address.',
    }
  }

  if (!password || password.length < 6) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'Password must be at least 6 characters.',
    }
  }

  let shouldRedirect = false
  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      console.error('[auth] signInWithPassword failed:', error.code, error.status, error.message)
      return formatAuthError(error, 'signin')
    }

    shouldRedirect = true
  } catch (err) {
    console.error('[auth] signInWithPassword unexpected error:', err)
    return {
      status: 'error',
      code: 'unexpected_error',
      message:
        err instanceof Error && err.message && err.message.toLowerCase() !== 'error'
          ? `Sign-in failed: ${err.message}`
          : 'Unexpected error during sign-in. Please try again.',
    }
  }

  if (shouldRedirect) {
    revalidatePath('/', 'layout')
    redirect('/')
  }

  return { status: 'error', code: 'unknown', message: 'Unable to complete sign-in.' }
}

/**
 * Sign Up with Email & Password
 */
export async function signUpWithPassword(
  formData: FormData
): Promise<AuthActionState> {
  const configError = getSupabaseConfigError()
  if (configError) return configError

  const rawEmail = formData.get('email')
  const rawPassword = formData.get('password')
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''
  const password = typeof rawPassword === 'string' ? rawPassword : ''

  if (!email || !email.includes('@')) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'Please enter a valid email address.',
    }
  }

  if (!password || password.length < 6) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'Password must be at least 6 characters.',
    }
  }

  let shouldRedirect = false
  try {
    const supabase = await createClient()
    const redirectTarget = await getRedirectTarget()

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectTarget,
      },
    })

    if (error) {
      console.error('[auth] signUp failed:', error.code, error.status, error.message)
      return formatAuthError(error, 'signup')
    }

    // Supabase returns a user with empty identities (and no session) if email already exists
    // when email enumeration protection is enabled.
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        status: 'error',
        code: 'user_already_exists',
        message:
          'An account with this email already exists. Switch to Sign In, or use Forgot / Set Password if you need to set a password.',
      }
    }

    if (data?.session) {
      shouldRedirect = true
    } else {
      revalidatePath('/', 'layout')
      return {
        status: 'success',
        message: `Account created! Check ${email} (including spam) for the confirmation link before signing in.`,
      }
    }
  } catch (err) {
    console.error('[auth] signUpWithPassword unexpected error:', err)
    return {
      status: 'error',
      code: 'unexpected_error',
      message:
        err instanceof Error && err.message && err.message.toLowerCase() !== 'error'
          ? `Sign-up failed: ${err.message}`
          : 'Unexpected error creating your account. Please try again.',
    }
  }

  if (shouldRedirect) {
    revalidatePath('/', 'layout')
    redirect('/')
  }

  return { status: 'error', code: 'unknown', message: 'Unable to complete sign-up.' }
}

/**
 * Send Password Reset / Set-Password Email
 */
export async function requestPasswordReset(
  formData: FormData
): Promise<AuthActionState> {
  const configError = getSupabaseConfigError()
  if (configError) return configError

  const rawEmail = formData.get('email')
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''

  if (!email || !email.includes('@')) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'Please enter a valid email address.',
    }
  }

  try {
    const supabase = await createClient()
    const callbackUrl = await getRedirectTarget()
    const redirectTo = `${callbackUrl}?next=${encodeURIComponent('/profile?setup=password')}`

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    })

    if (error) {
      console.error('[auth] resetPasswordForEmail failed:', error.code, error.status, error.message)
      return formatAuthError(error, 'signin')
    }

    return {
      status: 'success',
      message: `Password setup/reset email sent to ${email}. Click the link in your inbox (or spam folder) — once signed in, you can set your password on your Profile page.`,
    }
  } catch (err) {
    console.error('[auth] requestPasswordReset unexpected error:', err)
    return {
      status: 'error',
      code: 'unexpected_error',
      message:
        err instanceof Error && err.message && err.message.toLowerCase() !== 'error'
          ? `Could not send reset email: ${err.message}`
          : 'Unexpected error sending password reset email. Please try again.',
    }
  }
}

/**
 * Set New Password after clicking recovery link
 */
export async function updatePassword(
  formData: FormData
): Promise<AuthActionState> {
  const configError = getSupabaseConfigError()
  if (configError) return configError

  const rawPassword = formData.get('password')
  const password = typeof rawPassword === 'string' ? rawPassword : ''

  if (!password || password.length < 6) {
    return {
      status: 'error',
      code: 'validation_error',
      message: 'New password must be at least 6 characters.',
    }
  }

  let shouldRedirect = false
  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      console.error('[auth] updateUser password failed:', error.code, error.status, error.message)
      return formatAuthError(error, 'signin')
    }

    shouldRedirect = true
  } catch (err) {
    console.error('[auth] updatePassword unexpected error:', err)
    return {
      status: 'error',
      code: 'unexpected_error',
      message:
        err instanceof Error && err.message && err.message.toLowerCase() !== 'error'
          ? `Could not update password: ${err.message}`
          : 'Unexpected error updating password. Please try again.',
    }
  }

  if (shouldRedirect) {
    revalidatePath('/', 'layout')
    redirect('/')
  }

  return { status: 'error', code: 'unknown', message: 'Unable to update password.' }
}

/**
 * Sign Out
 */
export async function logout() {
  try {
    const supabase = await createClient()
    await supabase.auth.signOut()
  } catch (err) {
    console.error('[auth] logout error:', err)
  }
  revalidatePath('/', 'layout')
  redirect('/')
}
