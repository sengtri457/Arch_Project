import {
  SiAdobeillustrator,
  SiAdobeindesign,
  SiAdobelightroom,
  SiAdobephotoshop,
  SiAutocad,
  SiAutodeskrevit,
  SiBlender,
  SiRhinoceros,
  SiSketchup,
  SiUnrealengine,
} from "react-icons/si"
import { RenderIcon } from "@/components/render-icon"
import { cn } from "@/lib/utils"

interface Logo {
  match: RegExp
  icon: unknown
  color: string
  background: string
  /** The icon is a whole tile with the letters cut out, so the background shows through as the letters. */
  cutout?: boolean
}

const LOGOS: Logo[] = [
  { match: /sketch\s?up/i, icon: SiSketchup, color: "#005F9E", background: "#FFFFFF" },
  { match: /photoshop/i, icon: SiAdobephotoshop, color: "#001E36", background: "#31A8FF", cutout: true },
  { match: /indesign/i, icon: SiAdobeindesign, color: "#49021F", background: "#FF3366", cutout: true },
  { match: /illustrator/i, icon: SiAdobeillustrator, color: "#330000", background: "#FF9A00", cutout: true },
  { match: /lightroom/i, icon: SiAdobelightroom, color: "#001E36", background: "#31A8FF", cutout: true },
  { match: /autocad/i, icon: SiAutocad, color: "#E51050", background: "#FFFFFF" },
  { match: /revit/i, icon: SiAutodeskrevit, color: "#186BFF", background: "#FFFFFF" },
  { match: /blender/i, icon: SiBlender, color: "#E87D0D", background: "#FFFFFF" },
  { match: /rhino/i, icon: SiRhinoceros, color: "#801010", background: "#FFFFFF" },
  { match: /unreal/i, icon: SiUnrealengine, color: "#0E1128", background: "#FFFFFF" },
]

/** Decorative: always show the software name next to it. Software without a known logo gets its first letter. */
export function SoftwareLogo({ name, className }: { name: string; className?: string }) {
  const logo = LOGOS.find((l) => l.match.test(name))
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-[22%]", !logo && "bg-zinc-700 text-white [container-type:size]", className)}
      style={logo && !logo.cutout ? { backgroundColor: logo.background, color: logo.color } : undefined}
    >
      {logo?.cutout && (
        // Inset, so the bright letter color does not show around the edge of the tile.
        <span className="absolute inset-[12%]" style={{ backgroundColor: logo.background }} />
      )}
      {logo ? (
        <span className={cn("relative grid", logo.cutout ? "h-full w-full" : "h-[68%] w-[68%]")} style={{ color: logo.color }}>
          <RenderIcon icon={logo.icon} className="h-full w-full" />
        </span>
      ) : (
        <span className="text-[55cqw] font-bold uppercase leading-none">{name.trim().charAt(0)}</span>
      )}
    </span>
  )
}
