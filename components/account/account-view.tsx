"use client"

import { motion } from "framer-motion"
import { DashboardRail } from "@/components/dashboard/dashboard-rail"
import { HelpBox } from "@/components/dashboard/help-box"
import { MotionPreferences, SMOOTH_EASE } from "@/components/reveal"
import { ActiveDevicesCard } from "./active-devices-card"
import { ProfileSettings } from "./profile-settings"

interface AccountViewProps {
  userId: string
  email: string
  name: string
  avatarUrl: string | null
  onSaved: () => Promise<void>
  onSignOut: () => void
}

export function AccountView({ onSignOut, ...profile }: AccountViewProps) {
  return (
    <MotionPreferences>
      <div className="min-h-screen bg-[#060010] text-white lg:flex">
        <DashboardRail onSignOut={onSignOut} />
        <main className="min-w-0 flex-1 px-4 pb-28 pt-8 sm:px-6 lg:px-12 lg:pt-12">
          <motion.div
            className="mx-auto max-w-4xl"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: SMOOTH_EASE }}
          >
            <h1 className="text-3xl font-bold">Account settings</h1>
            <div className="mt-6 divide-y divide-white/10 rounded-[6px] border border-white/10 bg-[#0e0a18] px-5 sm:px-8">
              <ProfileSettings {...profile} />
              <ActiveDevicesCard userId={profile.userId} />
            </div>
            <HelpBox className="mt-6 lg:hidden" />
          </motion.div>
        </main>
      </div>
    </MotionPreferences>
  )
}
