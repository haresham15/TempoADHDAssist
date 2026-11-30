import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { type EmailOtpType } from '@supabase/supabase-js'

function buildRedirectWithCleanup(targetUrl: string, clearRecoveryCookie: boolean) {
  const res = NextResponse.redirect(targetUrl)
  if (clearRecoveryCookie) {
    res.cookies.set('tempo_auth_intent', '', { path: '/', maxAge: 0 })
  }
  return res
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  const authError = searchParams.get('error_description') || searchParams.get('error')
  let next = searchParams.get('next') ?? '/'

  const cookieStore = await cookies()
  const hasRecoveryIntent = cookieStore.get('tempo_auth_intent')?.value === 'recovery'

  // Prevent open-redirect attacks: next must be a relative path starting with / and not //
  if (!next.startsWith('/') || next.startsWith('//')) {
    next = '/'
  }

  if ((type === 'recovery' || hasRecoveryIntent) && next === '/') {
    next = '/profile?setup=password'
  }

  // Derive origin safely from forwarded headers if present
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto =
    request.headers.get('x-forwarded-proto') || (host?.includes('localhost') ? 'http' : 'https')
  const origin = host ? `${proto}://${host}` : new URL(request.url).origin

  if (authError) {
    console.error('[auth/callback] Upstream auth error:', authError)
    return buildRedirectWithCleanup(
      `${origin}/login?message=${encodeURIComponent(authError)}&type=error`,
      hasRecoveryIntent
    )
  }

  try {
    const supabase = await createClient()

    // 1. Handle token_hash verification (confirmation / recovery emails)
    if (token_hash && type) {
      const { error } = await supabase.auth.verifyOtp({
        type,
        token_hash,
      })

      if (!error) {
        return buildRedirectWithCleanup(`${origin}${next}`, true)
      }

      console.error('[auth/callback] verifyOtp error:', error.message)
      return buildRedirectWithCleanup(
        `${origin}/login?message=${encodeURIComponent(
          error.message || 'Could not verify login link. It may have expired.'
        )}&type=error`,
        true
      )
    }

    // 2. Handle PKCE code exchange (OAuth + PKCE recovery/signup)
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)

      if (!error) {
        return buildRedirectWithCleanup(`${origin}${next}`, true)
      }

      console.error('[auth/callback] exchangeCodeForSession error:', error.message)
      return buildRedirectWithCleanup(
        `${origin}/login?message=${encodeURIComponent(
          error.message ||
            'Could not complete sign-in link in this browser session. Please try signing in again.'
        )}&type=error`,
        true
      )
    }
  } catch (err) {
    console.error('[auth/callback] Unexpected error:', err)
    return buildRedirectWithCleanup(
      `${origin}/login?message=${encodeURIComponent(
        'Authentication callback failed unexpectedly. Please try again.'
      )}&type=error`,
      true
    )
  }

  // 3. Fallback when neither code nor token_hash is present
  return buildRedirectWithCleanup(
    `${origin}/login?message=${encodeURIComponent(
      'That link is missing verification parameters or has expired. Please request a fresh one.'
    )}&type=error`,
    true
  )
}
