import { getPlayAccess, handle, requireUser } from "@/lib/gamification/play-server"

export const dynamic = "force-dynamic"

export async function GET() {
  return handle(async () => {
    const { user, service } = await requireUser()
    return getPlayAccess(service, user)
  })
}
