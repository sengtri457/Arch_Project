"use client"

import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/components/auth-provider"
import { fetchJson } from "@/lib/fetch-json"
import type { PlayAccess } from "@/lib/gamification/play-access"
import { queryKeys } from "@/lib/react-query/query-keys"

/** The key sits under "gamification", so finishing a lesson refreshes it. */
export function usePlayAccess() {
  const { user, loading } = useAuth()
  const query = useQuery({
    queryKey: queryKeys.gamification.playAccess(user?.id ?? "none"),
    queryFn: () => fetchJson<PlayAccess>("/api/play-access"),
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000,
  })
  return {
    user,
    unlocked: Boolean(user && query.data?.unlocked),
    hasCourseAccess: Boolean(user && query.data?.hasCourseAccess),
    continueHref: query.data?.continueHref ?? "/courses",
    isLoading: loading || query.isLoading,
    error: query.error,
  }
}
