import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { type EmailOtpType } from '@supabase/supabase-js'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  const authError = searchParams.get('error_description') || searchParams.get('error')
  let next = searchParams.get('next') ?? '/'

  // Prevent open-redirect attacks: next must be a relative path starting with / and not //
  if (!next.startsWith('/') || next.startsWith('//')) {
    next = '/'
  }
  if (type === 'recovery' && next === '/') {
    next = '/profile?setup=password'
  }

  // Derive origin safely from forwarded headers if present
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || (host?.includes('localhost') ? 'http' : 'https')
  const origin = host ? `${proto}://${host}` : new URL(request.url).origin

  if (authError) {
    console.error('[auth/callback] Upstream auth error:', authError)
    return NextResponse.redirect(
      `${origin}/login?message=${encodeURIComponent(authError)}&type=error`
    )
  }

  try {
    const supabase = await createClient()

    // 1. Handle token_hash verification (Magic links, OTP, confirmation emails)
    if (token_hash && type) {
      const { error } = await supabase.auth.verifyOtp({
        type,
        token_hash,
      })

      if (!error) {
        return NextResponse.redirect(`${origin}${next}`)
      }

      console.error('[auth/callback] verifyOtp error:', error.message)
      return NextResponse.redirect(
        `${origin}/login?message=${encodeURIComponent(error.message || 'Could not verify login link. It may have expired.')}&type=error`
      )
    }

    // 2. Handle PKCE code exchange
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)

      if (!error) {
        return NextResponse.redirect(`${origin}${next}`)
      }

      console.error('[auth/callback] exchangeCodeForSession error:', error.message)
      return NextResponse.redirect(
        `${origin}/login?message=${encodeURIComponent(error.message || 'Could not authenticate with that link. Try signing in again from this browser.')}&type=error`
      )
    }
  } catch (err) {
    console.error('[auth/callback] Unexpected error:', err)
    return NextResponse.redirect(
      `${origin}/login?message=${encodeURIComponent('Authentication callback failed unexpectedly. Please try signing in again.')}&type=error`
    )
  }

  // 3. Fallback when neither code nor token_hash is present
  return NextResponse.redirect(
    `${origin}/login?message=${encodeURIComponent('That login link is missing verification parameters or has expired. Please request a new link.')}&type=error`
  )
}
