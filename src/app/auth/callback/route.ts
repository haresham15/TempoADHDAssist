import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { type EmailOtpType } from '@supabase/supabase-js'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  let next = searchParams.get('next') ?? '/'

  // Prevent open-redirect attacks: next must be a relative path starting with / and not //
  if (!next.startsWith('/') || next.startsWith('//')) {
    next = '/'
  }

  // Derive origin safely from forwarded headers if present
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || (host?.includes('localhost') ? 'http' : 'https')
  const origin = host ? `${proto}://${host}` : new URL(request.url).origin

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

    console.error('verifyOtp callback error:', error.message)
    return NextResponse.redirect(
      `${origin}/login?message=${encodeURIComponent(error.message || 'Could not verify login link.')}`
    )
  }

  // 2. Handle PKCE code exchange
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      return NextResponse.redirect(`${origin}${next}`)
    }

    console.error('exchangeCodeForSession callback error:', error.message)
    return NextResponse.redirect(
      `${origin}/login?message=${encodeURIComponent(error.message || 'Could not authenticate with that link.')}`
    )
  }

  // 3. Fallback when neither code nor token_hash is present
  return NextResponse.redirect(`${origin}/login?message=Could not login with that link`)
}
