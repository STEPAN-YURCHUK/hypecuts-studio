"use client"

import { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { CrLine, PlatformChips } from "@/components/platform-chips"
import { ClipActions } from "@/components/clip-actions"
import { groupPosts, type SlotGroup } from "@/components/post-groups"
import { useApi } from "@/hooks/use-api"
import type { Post } from "@/lib/api"
import { dayKey, fmtDay, fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Строки календаря — периоды дня по Киеву, а не точные слоты: в расписании живут и слоты
 * Studio (10:05/13:05/16:35/19:35/22:05), и импортированные из Posty времена (13:00, 00:00…).
 */
const PERIODS = [
  { key: "night", label: "Ночь", range: "00–06", from: 0, to: 6 },
  { key: "morning", label: "Утро", range: "06–12", from: 6, to: 12 },
  { key: "day", label: "День", range: "12–17", from: 12, to: 17 },
  { key: "evening", label: "Вечер", range: "17–21", from: 17, to: 21 },
  { key: "late", label: "Поздно", range: "21–24", from: 21, to: 24 },
]
const periodOf = (iso: string) => {
  const h = Number(fmtTime(iso).slice(0, 2))
  return PERIODS.find((p) => h >= p.from && h < p.to)!.key
}

/** Понедельник недели по Киеву, смещённой на `offset` недель. */
function weekDays(offset: number): string[] {
  const today = dayKey(new Date())
  const [y, m, d] = today.split("-").map(Number)
  const base = new Date(Date.UTC(y, m - 1, d))
  const monday = new Date(base.getTime() - ((base.getUTCDay() + 6) % 7) * 86400_000 + offset * 7 * 86400_000)
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 86400_000).toISOString().slice(0, 10))
}

export default function CalendarPage() {
  const [offset, setOffset] = useState(0)
  const days = useMemo(() => weekDays(offset), [offset])
  // Окно с запасом в сутки с обеих сторон — границы дня по Киеву ≠ UTC
  const from = new Date(`${days[0]}T00:00:00Z`).getTime() - 86400_000
  const to = new Date(`${days[6]}T00:00:00Z`).getTime() + 2 * 86400_000
  const { data, mutate } = useApi<Post[]>(`/posts?from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`, { refreshInterval: 15000 })
  const [showCancelled, setShowCancelled] = useState(false)

  const cells = useMemo(() => {
    const map = new Map<string, SlotGroup[]>()
    const posts = (data || []).filter((p) => showCancelled || p.status !== "CANCELLED")
    for (const group of groupPosts(posts)) {
      const key = `${dayKey(group.scheduledAt)}|${periodOf(group.scheduledAt)}`
      map.set(key, [...(map.get(key) || []), group])
    }
    return map
  }, [data, showCancelled])

  const today = dayKey(new Date())
  // Ночь показываем, только если в неделе что-то есть ночью
  const rows = PERIODS.filter((p) => p.key !== "night" || days.some((d) => cells.has(`${d}|night`)))
  const perDay = (day: string) => PERIODS.reduce((n, p) => n + (cells.get(`${day}|${p.key}`)?.length || 0), 0)

  return (
    <>
      <PageHeader
        title="Календарь"
        subtitle="Что и когда выходит (время по Киеву; новые клипы Studio ставит в 10:05, 13:05, 16:35, 19:35, 22:05). У постов кампаний — строка CR: отправлена ли ссылка в Content Rewards (✓ отправлено, ⏳ отправляется, «после выхода» — ещё не вышел, пропущено — окно 30 мин закрылось). Наведи на карточку — снять с расписания или удалить."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setShowCancelled((v) => !v)}>
              {showCancelled ? "Скрыть отменённые" : "Показать отменённые"}
            </Button>
            <Button variant="outline" size="icon" onClick={() => setOffset((o) => o - 1)}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOffset(0)} disabled={offset === 0}>
              Эта неделя
            </Button>
            <Button variant="outline" size="icon" onClick={() => setOffset((o) => o + 1)}>
              <ChevronRight />
            </Button>
          </>
        }
      />

      {/* Телефон: список по дням вместо сетки 7×5 */}
      <div className="grid gap-4 lg:hidden">
        {days.map((day) => {
          const groups = PERIODS.flatMap((p) => cells.get(`${day}|${p.key}`) || []).sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt))
          return (
            <section key={day}>
              <h2 className={cn("mb-2 flex items-baseline gap-2 text-sm font-bold first-letter:uppercase", day === today && "text-primary")}>
                {fmtDay(`${day}T12:00:00Z`)}
                {day === today && <span className="text-[11px] font-semibold uppercase">сегодня</span>}
                <span className="ml-auto text-[11px] font-normal text-muted-foreground">{groups.length ? `${groups.length} клип(ов)` : "пусто"}</span>
              </h2>
              {groups.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {groups.map((g) => (
                    <SlotCard key={g.key} group={g} onChange={() => mutate()} />
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">Ничего не запланировано</div>
              )}
            </section>
          )
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
        <div className="grid min-w-[980px] grid-cols-[72px_repeat(7,minmax(0,1fr))]">
          <div className="border-b border-border bg-card" />
          {days.map((day) => (
            <div
              key={day}
              className={cn("border-b border-l border-border bg-card px-3 py-2.5", day === today && "bg-primary/10")}
            >
              <div className={cn("text-sm font-bold first-letter:uppercase", day === today && "text-primary")}>{fmtDay(`${day}T12:00:00Z`)}</div>
              <div className="text-[11px] text-muted-foreground">{perDay(day) ? `${perDay(day)} клип(ов)` : "пусто"}</div>
            </div>
          ))}

          {rows.map((period) => (
            <div key={period.key} className="contents">
              <div className="border-b border-border px-2 py-3 text-right text-xs text-muted-foreground">
                <div className="font-semibold text-foreground/80">{period.label}</div>
                <div className="font-mono text-[10px]">{period.range}</div>
              </div>
              {days.map((day) => {
                const groups = cells.get(`${day}|${period.key}`) || []
                return (
                  <div key={day} className={cn("min-h-[92px] border-b border-l border-border p-1.5", day === today && "bg-primary/[0.03]")}>
                    {groups.map((g) => (
                      <SlotCard key={g.key} group={g} onChange={() => mutate()} />
                    ))}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

function SlotCard({ group, onChange }: { group: SlotGroup; onChange: () => void }) {
  const posted = group.posts.some((p) => p.status === "POSTED")
  const failed = group.posts.some((p) => p.status === "FAILED")
  const draft = group.posts.some((p) => p.meta?.draft)
  const cancelled = group.posts.every((p) => p.status === "CANCELLED")
  return (
    <div
      className={cn(
        "group/slot relative mb-1 rounded-lg border bg-card/80 p-2 text-xs",
        posted ? "border-emerald-400/40" : failed ? "border-red-400/40" : "border-border",
        draft && "border-dashed",
        cancelled && "opacity-40",
      )}
      title={group.posts.map((p) => p.caption).find(Boolean) || ""}
    >
      <div className="mb-1 line-clamp-2 font-bold italic leading-tight">{group.clip?.hook1 || `Клип #${group.clipId}`}</div>
      <div className="mb-1.5 truncate text-[10px] text-muted-foreground">
        <span className="font-mono font-semibold text-foreground/80">{fmtTime(group.scheduledAt)}</span> · #{group.clipId} · {group.clip?.streamer || group.clip?.campaignKey}
        {draft && " · черновик"}
      </div>
      <PlatformChips posts={group.posts} />
      <CrLine posts={group.posts} />
      {/* Снять/удалить — только пока ничего не вышло; появляются по наведению */}
      {!posted && !cancelled && (
        <div className="mt-1.5 flex gap-0.5 lg:hidden lg:group-hover/slot:flex">
          <ClipActions clipId={group.clipId} status={group.clip?.status} onChange={onChange} compact />
        </div>
      )}
    </div>
  )
}

