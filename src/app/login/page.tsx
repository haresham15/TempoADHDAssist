import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import LoginForm from './LoginForm'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; setup?: string }>
}) {
  const params = await searchParams
  const isRecoveryView =
    params.mode === 'update-password' || params.setup === 'password'

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user && !isRecoveryView) {
    redirect('/')
  }

  return (
    <main className="page-container" style={{ padding: "1.5rem", maxWidth: "600px", margin: "0 auto", display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <Suspense fallback={<div style={{ textAlign: "center", padding: "3rem", color: "var(--text-secondary)" }}>Loading authentication...</div>}>
        <LoginForm />
      </Suspense>
    </main>
  )
}
