import { cn } from "@/lib/utils"
import { TONE_CLASS, type Tone } from "@/lib/format"

/** Маленькая пилюля статуса — как пилюли на панели клипа. */
export function Pill({ tone = "muted", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset", TONE_CLASS[tone], className)}>
      {children}
    </span>
  )
}
