'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'

async function getRedirectTarget() {
  const headerList = await headers()
  const host = headerList.get('x-forwarded-host') || headerList.get('host') || 'localhost:3000'
  const proto = headerList.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || `${proto}://${host}`
  return `${siteUrl.replace(/\/$/, '')}/auth/callback`
}

/**
 * Passwordless Magic Link Sign-In / Sign-Up
 */
export async function signInWithMagicLink(formData: FormData) {
  const supabase = await createClient()

  const rawEmail = formData.get('email') as string
  const email = rawEmail?.trim().toLowerCase()

  if (!email || !email.includes('@')) {
    redirect('/login?message=Please%20enter%20a%20valid%20email%20address&type=error&mode=magic')
  }

  const redirectTarget = await getRedirectTarget()

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: redirectTarget,
    },
  })

  if (error) {
    redirect(`/login?message=${encodeURIComponent(error.message)}&type=error&mode=magic`)
  }

  revalidatePath('/', 'layout')
  redirect('/login?message=Check%20your%20email%20for%20the%20login%20link&type=success&mode=magic')
}

// Backwards-compatible default
export async function login(formData: FormData) {
  return signInWithMagicLink(formData)
}

/**
 * Sign In with Email & Password
 */
export async function signInWithPassword(formData: FormData) {
  const supabase = await createClient()

  const rawEmail = formData.get('email') as string
  const password = formData.get('password') as string
  const email = rawEmail?.trim().toLowerCase()

  if (!email || !email.includes('@')) {
    redirect('/login?message=Please%20enter%20a%20valid%20email%20address&type=error&mode=password&authType=signin')
  }

  if (!password || password.length < 6) {
    redirect('/login?message=Password%20must%20be%20at%20least%206%20characters&type=error&mode=password&authType=signin')
  }

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    redirect(`/login?message=${encodeURIComponent(error.message)}&type=error&mode=password&authType=signin`)
  }

  revalidatePath('/', 'layout')
  redirect('/')
}

/**
 * Sign Up with Email & Password
 */
export async function signUpWithPassword(formData: FormData) {
  const supabase = await createClient()

  const rawEmail = formData.get('email') as string
  const password = formData.get('password') as string
  const email = rawEmail?.trim().toLowerCase()

  if (!email || !email.includes('@')) {
    redirect('/login?message=Please%20enter%20a%20valid%20email%20address&type=error&mode=password&authType=signup')
  }

  if (!password || password.length < 6) {
    redirect('/login?message=Password%20must%20be%20at%20least%206%20characters&type=error&mode=password&authType=signup')
  }

  const redirectTarget = await getRedirectTarget()

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: redirectTarget,
    },
  })

  if (error) {
    redirect(`/login?message=${encodeURIComponent(error.message)}&type=error&mode=password&authType=signup`)
  }

  // If session is already created (e.g., auto-confirm enabled in Supabase)
  if (data?.session) {
    revalidatePath('/', 'layout')
    redirect('/')
  }

  // Otherwise email confirmation was dispatched
  revalidatePath('/', 'layout')
  redirect('/login?message=Account%20created!%20Check%20your%20email%20to%20confirm%20your%20account.&type=success&mode=password&authType=signup')
}

/**
 * Sign Out
 */
export async function logout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/')
}
