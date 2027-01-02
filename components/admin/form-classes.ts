import * as play from "@/components/play/play-config"
import { cn } from "@/lib/utils"

/** The Play form styles with the smaller corners of the admin pages. */
export const inputClass = cn(play.inputClass, "rounded-[6px]")
export const primaryButton = cn(play.primaryButton, "rounded-[6px]")
export const secondaryButton = cn(play.secondaryButton, "rounded-[6px]")
