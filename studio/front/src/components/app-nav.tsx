"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BarChart3, Bot, CalendarDays, Clapperboard, LayoutDashboard, Lightbulb, ListTodo, Megaphone, Menu, Palette, Radar, X } from "lucide-react"
import { Logo } from "@/components/logo"
import { useApi } from "@/hooks/use-api"
import type { DashboardSummary } from "@/lib/api"
import { fmtIn } from "@/lib/format"
import { Hint } from "@/components/hint"
import { HINT } from "@/lib/hints"
import { cn } from "@/lib/utils"

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: (s: DashboardSummary) => number }

const NAV: NavItem[] = [
  { href: "/", label: "Обзор", icon: LayoutDashboard },
  { href: "/clips", label: "Клипы", icon: Clapperboard, badge: (s) => s.inReview },
  { href: "/calendar", label: "Календарь", icon: CalendarDays },
  { href: "/campaigns", label: "Кампании", icon: Megaphone },
  { href: "/tasks", label: "Задачи", icon: ListTodo },
  { href: "/sources", label: "Источники", icon: Radar },
  { href: "/designs", label: "Дизайны", icon: Palette },
  { href: "/analytics", label: "Аналитика", icon: BarChart3 },
  { href: "/ideas", label: "Идеи", icon: Lightbulb, badge: (s) => s.proposalsPending },
  { href: "/agents", label: "Агенты", icon: Bot, badge: (s) => s.incidentsEscalated },
]

export function AppNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { data } = useApi<DashboardSummary>("/dashboard/summary", { refreshInterval: 5000 })

  const nav = (
    <>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon, badge }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href)
          const count = data && badge ? badge(data) : 0
          return (
            <Link
              key={href}
              href={href}
              // Мобильное меню закрывается при переходе
              onClick={() => setOpen(false)}
              className={cn(
                "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
                active && "bg-sidebar-accent text-foreground",
              )}
            >
              {active && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary shadow-[0_0_8px] shadow-primary" />}
              <Icon className={cn("size-4", active && "text-primary")} />
              {label}
              {count > 0 && (
                <span className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-primary-foreground">{count}</span>
              )}
            </Link>
          )
        })}
      </nav>
      <SystemStatus data={data} />
    </>
  )

  return (
    <>
      {/* Десктоп: постоянный сайдбар */}
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-5 lg:flex">
        <Link href="/" className="mb-7 px-1.5">
          <Logo />
        </Link>
        {nav}
      </aside>

      {/* Мобильный: шапка + выезжающее меню */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-sidebar-border bg-sidebar/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/">
          <Logo />
        </Link>
        <button type="button" onClick={() => setOpen((v) => !v)} className="rounded-lg p-2 text-muted-foreground hover:bg-sidebar-accent" aria-label="Меню">
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </header>
      {open && (
        <div className="fixed inset-0 top-[61px] z-30 flex flex-col bg-sidebar px-4 py-4 lg:hidden">
          {nav}
        </div>
      )}
    </>
  )
}

/** Низ сайдбара: режим публикации, подписка, кто из агентов работает прямо сейчас. */
function SystemStatus({ data }: { data?: DashboardSummary }) {
  if (!data) return <div className="mt-auto h-28 animate-pulse rounded-xl bg-muted/40" />
  const five = data.subscription?.fiveHour
  const pct = five ? Math.round(five.utilization * 100) : null
  return (
    <div className="mt-auto grid gap-2.5 rounded-xl border border-sidebar-border bg-background/40 p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">Публикация</span>
        <Hint content={data.publishMode === "live" ? HINT.PUBLISH_LIVE : HINT.PUBLISH_DRAFT} side="right">
          {data.publishMode === "live" ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" /> В ЭФИРЕ
            </span>
          ) : (
            <span className="font-semibold text-amber-300">ЧЕРНОВИКИ</span>
          )}
        </Hint>
      </div>
      {pct != null && (
        <div className="grid gap-1">
          <div className="flex items-center justify-between">
            <Hint content={HINT.SUBSCRIPTION} side="right">
              <span className="text-muted-foreground">Подписка 5 ч</span>
            </Hint>
            <span className={cn("font-mono", pct >= 85 ? "text-red-300" : pct >= 60 ? "text-amber-300" : "text-foreground")}>{pct}%</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", pct >= 85 ? "bg-red-400" : pct >= 60 ? "bg-amber-400" : "bg-primary")} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">Агенты</span>
        {data.running.length ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" /> {data.running.map((r) => r.agent.charAt(0) + r.agent.slice(1).toLowerCase()).join(", ")}
          </span>
        ) : (
          <Hint content={data.agentsPaused ? HINT.SUBSCRIPTION : HINT.AGENTS_IDLE} side="right">
            <span className="text-muted-foreground">{data.agentsPaused ? `пауза ${fmtIn(data.agentsPaused.until)}` : "ждут"}</span>
          </Hint>
        )}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">Guardian</span>
        <Hint content={data.incidentsEscalated ? HINT.GUARDIAN_ESCALATED : HINT.GUARDIAN_AUTO} side="right">
          <span className={data.incidentsEscalated ? "font-semibold text-amber-300" : "text-muted-foreground"}>
            {data.incidentsEscalated ? `ждёт тебя: ${data.incidentsEscalated}` : data.guardianMode === "auto" ? "чинит сам" : "только сообщает"}
          </span>
        </Hint>
      </div>
    </div>
  )
}
