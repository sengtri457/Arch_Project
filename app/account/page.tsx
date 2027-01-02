"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { AccountView } from "@/components/account/account-view"
import { useAuth } from "@/components/auth-provider"

export default function AccountPage() {
  const { user, profile, loading, signOut, refreshProfile } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) router.push("/login")
  }, [user, loading, router])

  if (loading || !user) {
    return (
      <main role="status" className="flex min-h-screen items-center justify-center bg-[#060010]">
        <Loader2 className="size-8 animate-spin text-[#9ACD32]" aria-hidden="true" />
        <span className="sr-only">Loading your account</span>
      </main>
    )
  }

  return (
    <AccountView
      userId={user.id}
      email={user.email ?? ""}
      name={profile?.full_name ?? ""}
      avatarUrl={profile?.avatar_url ?? null}
      onSaved={refreshProfile}
      onSignOut={async () => {
        await signOut()
        router.push("/")
      }}
    />
  )
}
