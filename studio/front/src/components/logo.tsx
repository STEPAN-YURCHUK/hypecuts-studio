import { useId } from "react"
import { cn } from "@/lib/utils"

/**
 * Знак HypeCuts: наклонная H с лаймовым градиентом, белой «прорезью» (cut) и свечением —
 * как лого/hypecuts_H_v1_glow.png и аватар канала.
 */
export function LogoMark({ className }: { className?: string }) {
  // Уникальные id: на странице два логотипа (сайдбар и мобильная шапка), а url(#id) берёт первый,
  // даже если он скрыт — тогда градиент не рисуется
  const uid = useId().replace(/:/g, "")
  const lime = `hc-lime-${uid}`
  const glow = `hc-glow-${uid}`
  return (
    <svg viewBox="0 0 64 64" className={cn("size-10", className)} aria-hidden>
      <defs>
        <linearGradient id={lime} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E6FF4D" />
          <stop offset="100%" stopColor="#9FE314" />
        </linearGradient>
        <filter id={glow} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feColorMatrix in="b" type="matrix" values="0 0 0 0 0.78  0 0 0 0 1  0 0 0 0 0.18  0 0 0 0.7 0" />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${glow})`} strokeLinejoin="round">
        {/* левая и правая стойки + перекладина, наклон как у курсива бренда */}
        <path d="M13 54 L25 54 L35 10 L23 10 Z" fill={`url(#${lime})`} stroke={`url(#${lime})`} strokeWidth="2.5" />
        <path d="M37 54 L49 54 L59 10 L47 10 Z" fill={`url(#${lime})`} stroke={`url(#${lime})`} strokeWidth="2.5" />
        <path d="M21 37 L46 37 L48 28 L23 28 Z" fill={`url(#${lime})`} stroke={`url(#${lime})`} strokeWidth="2.5" />
      </g>
      {/* «cut»: тёмная щель + белая линия поперёк знака */}
      <line x1="4" y1="43" x2="62" y2="25" stroke="var(--sidebar, #0b0e16)" strokeWidth="5" strokeLinecap="round" />
      <line x1="5" y1="42.5" x2="61" y2="25.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

/** Знак + вордмарк HYPE(белый)CUTS(лайм) + подпись. */
export function Logo({ subtitle = "STUDIO", className }: { subtitle?: string; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-none">
        <span className="block -skew-x-12 font-display text-[21px] font-black tracking-tight">
          <span className="text-white">HYPE</span>
          <span className="text-primary drop-shadow-[0_0_10px_rgba(200,255,46,0.45)]">CUTS</span>
        </span>
        <span className="mt-1 block pl-0.5 text-[10px] font-semibold tracking-[0.32em] text-muted-foreground">{subtitle}</span>
      </span>
    </span>
  )
}
