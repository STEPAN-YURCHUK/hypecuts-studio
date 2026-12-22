"use client"

import Link from "next/link"
import { ArrowRight, CheckCircle2, Clapperboard, Gauge, Layers, Lightbulb, ShieldAlert } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { Hint } from "@/components/hint"
import { HINT } from "@/lib/hints"
import { CrLine, PlatformChips } from "@/components/platform-chips"
import { groupPosts } from "@/components/post-groups"
import { ViewsChart } from "@/components/views-chart"
import { useApi } from "@/hooks/use-api"
import { useNow } from "@/hooks/use-now"
import type { AgentStats, AnalyticsOverview, DashboardSummary, Post } from "@/lib/api"
import { dayKey, fmtAgo, fmtDay, fmtIn, fmtMoney, fmtNum, fmtTime } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Запас клипов, ниже которого стоит беспокоиться (Guardian запускает Scout при < 5). */
const STOCK_LOW = 5

const AGENT_TITLE: Record<string, string> = { SCOUT: "Scout", EDITOR: "Editor", PUBLISHER: "Publisher", ANALYST: "Analyst", GUARDIAN: "Guardian" }

function greeting() {
  const h = Number(new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Kiev", hour: "2-digit", hour12: false }).format(new Date()))
  return h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер"
}

export default function OverviewPage() {
  const now = useNow()
  const summary = useApi<DashboardSummary>("/dashboard/summary")
  const week = useApi<AnalyticsOverview>("/analytics/overview?days=7", { refreshInterval: 60000 })
  const twoWeeks = useApi<AnalyticsOverview>("/analytics/overview?days=14", { refreshInterval: 120000 })
  const stats = useApi<AgentStats>("/agent-runs/stats", { refreshInterval: 5000 })
  // С запасом на весь текущий день по Киеву — иначе ночные посты не попадают в «Вышло сегодня»
  const from = new Date(now - 26 * 3600_000).toISOString()
  const to = new Date(now + 36 * 3600_000).toISOString()
  const posts = useApi<Post[]>(`/posts?from=${from}&to=${to}`, { refreshInterval: 30000 })

  const s = summary.data
  const today = dayKey(new Date())
  const groups = groupPosts((posts.data || []).filter((p) => p.status !== "CANCELLED" && dayKey(p.scheduledAt) >= today))
  const postedToday = groups.filter((g) => dayKey(g.scheduledAt) === today && g.posts.some((p) => p.status === "POSTED")).length
  const five = s?.subscription?.fiveHour ? Math.round(s.subscription.fiveHour.utilization * 100) : null

  return (
    <>
      <PageHeader
        title={greeting()}
        subtitle={
          s ? (
            <>
              {s.publishMode === "live" ? "Публикация в эфире" : "Режим черновиков — в соцсети ничего не уходит"} · Guardian {s.guardianMode === "auto" ? "чинит сам" : "только сообщает"}
            </>
          ) : undefined
        }
      />

      {/* ---------------- Нужно твоё внимание */}
      <section className="mb-6">
        {!s ? (
          <Skeleton className="h-28" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {s.inReview > 0 && (
              <Attention href="/clips" icon={Clapperboard} tone="brand" title={`${s.inReview} ${plural(s.inReview, "клип ждёт", "клипа ждут", "клипов ждут")} модерации`} text="✅ — в расписание, ❌ — Editor переделает" />
            )}
            {s.proposalsPending > 0 && (
              <Attention href="/ideas" icon={Lightbulb} tone="info" title={`${s.proposalsPending} ${plural(s.proposalsPending, "идея", "идеи", "идей")} от Analyst`} text="Одобренное попадёт в playbook" />
            )}
            {s.incidentsEscalated > 0 && (
              <Attention href="/agents" icon={ShieldAlert} tone="warn" title={`Guardian: ${s.incidentsEscalated} ${plural(s.incidentsEscalated, "вопрос", "вопроса", "вопросов")}`} text={s.incidents[0]?.summary || ""} />
            )}
            {five != null && five >= 85 && (
              <Attention href="/agents" icon={Gauge} tone="danger" title={`Подписка ${five}%`} text={`Сброс ${fmtIn(s.subscription?.fiveHour?.resetsAt || null)} — плановые агенты на паузе`} />
            )}
            {s.stock < STOCK_LOW && <Attention href="/sources" icon={Layers} tone="warn" title={`Запас всего ${s.stock}`} text="Guardian запустит Scout вне расписания" />}
            {!s.inReview && !s.proposalsPending && !s.incidentsEscalated && (five == null || five < 85) && s.stock >= STOCK_LOW && (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-4 py-4 sm:col-span-2 xl:col-span-4">
                <CheckCircle2 className="size-5 text-emerald-400" />
                <div>
                  <div className="font-semibold">Всё спокойно</div>
                  <div className="text-sm text-muted-foreground">Ничего не ждёт тебя — система работает сама.</div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ---------------- Цифры */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Просмотры за 7 дней" value={week.data ? fmtNum(week.data.totals.views) : undefined} hint={week.data ? `${week.data.totals.clips} клипов · ${week.data.totals.posts} постов` : ""} />
        <Kpi label="Заработок CR" value={week.data ? fmtMoney(week.data.totals.earningsCents) : undefined} hint="оценка по CPM до выплаты" />
        <Kpi label="Вышло сегодня" value={posts.data ? `${postedToday}/5` : undefined} hint="цель — 5 клипов в день" progress={Math.min(1, postedToday / 5)} />
        <Kpi label="Запас" value={s ? String(s.stock) : undefined} hint="в работе и в расписании" warn={Boolean(s && s.stock < STOCK_LOW)} />
      </div>

      {/* ---------------- Сегодня + агенты */}
      <div className="mt-6 grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Сегодня и завтра</CardTitle>
              <Link href="/calendar" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              календарь <ArrowRight className="size-3" />
            </Link>
            </div>
          </CardHeader>
          <CardContent>
            {!posts.data && <Skeleton className="h-48" />}
            {posts.data && !groups.length && <p className="py-8 text-center text-sm text-muted-foreground">Ближайшие сутки пусто — одобри клипы, планировщик раскидает их по слотам.</p>}
            <ol className="relative grid gap-1">
              {groups.map((g, i) => {
                const posted = g.posts.some((p) => p.status === "POSTED")
                const past = new Date(g.scheduledAt).getTime() < now
                const newDay = i === 0 || dayKey(groups[i - 1].scheduledAt) !== dayKey(g.scheduledAt)
                return (
                  <li key={g.key}>
                    {newDay && <div className="mb-1 mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0">{dayKey(g.scheduledAt) === today ? "Сегодня" : fmtDay(g.scheduledAt)}</div>}
                    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2", !past && "bg-background/40")}>
                      <span className={cn("w-12 shrink-0 font-mono text-sm", past ? "text-muted-foreground" : "font-semibold")}>{fmtTime(g.scheduledAt)}</span>
                      <span className={cn("size-2 shrink-0 rounded-full", posted ? "bg-emerald-400" : past ? "bg-amber-400" : "bg-primary/60")} title={posted ? "вышел" : past ? "проверяется" : "в расписании"} />
                      <div className="min-w-0 flex-1 basis-40">
                        <div className={cn("truncate text-sm font-semibold italic", past && !posted && "text-muted-foreground")}>
                          {g.posts.some((p) => p.crCampaignId) && <Hint content={HINT.CAMPAIGN_CLIP}><span>💰&nbsp;</span></Hint>}
                          {g.clip?.hook1 || `Клип #${g.clipId}`}
                        </div>
                      </div>
                      <div>
                        <PlatformChips posts={g.posts} />
                        <CrLine posts={g.posts} />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Агенты</CardTitle>
              <Link href="/agents" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              подробно <ArrowRight className="size-3" />
            </Link>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {!stats.data && <Skeleton className="h-48" />}
            {stats.data?.agents.map((a) => (
              <div key={a.agent} className={cn("flex items-center gap-3 rounded-lg px-2.5 py-2", a.state === "running" ? "bg-primary/10 ring-1 ring-primary/30" : "bg-background/40")}>
                <span className={cn("size-2 shrink-0 rounded-full", a.state === "running" ? "animate-pulse bg-primary" : a.state === "queued" ? "bg-sky-400" : "bg-muted-foreground/40")} />
                <span className="w-20 shrink-0 text-sm font-semibold">{AGENT_TITLE[a.agent]}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {a.running
                    ? a.running.task
                    : a.queue.waiting
                      ? `в очереди: ${a.queue.waiting}`
                      : a.schedule.nextAt
                        ? `следующий запуск ${fmtIn(a.schedule.nextAt)}`
                        : a.last
                          ? `последний ${fmtAgo(a.last.finishedAt || a.last.startedAt)}`
                          : "ждёт событий"}
                </span>
                {a.day?.failed ? <Hint content={HINT.AGENT_FAILED}><Pill tone="danger">{a.day.failed} ✕</Pill></Hint> : null}
              </div>
            ))}
            {stats.data?.subscription && (
              <div className="mt-2 grid grid-cols-2 gap-3 border-t border-border/60 pt-3 text-xs [&>*]:min-w-0">
                <Usage label="Подписка · 5 ч" value={stats.data.subscription.fiveHour?.utilization} reset={stats.data.subscription.fiveHour?.resetsAt} />
                <Usage label="Подписка · неделя" value={stats.data.subscription.sevenDay?.utilization} reset={stats.data.subscription.sevenDay?.resetsAt} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ---------------- График */}
      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Просмотры по дню публикации · 14 дней</CardTitle>
            <Link href="/analytics" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            аналитика <ArrowRight className="size-3" />
          </Link>
          </div>
        </CardHeader>
        <CardContent>{twoWeeks.data ? <ViewsChart data={twoWeeks.data.daily} /> : <Skeleton className="h-64" />}</CardContent>
      </Card>
    </>
  )
}

const TONE: Record<string, string> = {
  brand: "border-primary/40 bg-primary/10 shadow-[0_0_40px_-18px] shadow-primary/60",
  info: "border-sky-400/30 bg-sky-500/5",
  warn: "border-amber-400/35 bg-amber-500/5",
  danger: "border-red-400/40 bg-red-500/10",
}
const ICON_TONE: Record<string, string> = { brand: "text-primary", info: "text-sky-300", warn: "text-amber-300", danger: "text-red-300" }

function Attention({ href, icon: Icon, tone, title, text }: { href: string; icon: React.ComponentType<{ className?: string }>; tone: string; title: string; text: string }) {
  return (
    <Link href={href} className={cn("group flex items-start gap-3 rounded-xl border px-4 py-3.5 transition-colors hover:bg-muted/30", TONE[tone])}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", ICON_TONE[tone])} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{title}</div>
        <div className="line-clamp-2 text-xs text-muted-foreground">{text}</div>
      </div>
      <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}

function Kpi({ label, value, hint, progress, warn }: { label: string; value?: string; hint: string; progress?: number; warn?: boolean }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1.5">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        {value === undefined ? <Skeleton className="h-9 w-24" /> : <div className={cn("-skew-x-12 font-display text-3xl font-black tracking-tight", warn && "text-amber-300")}>{value}</div>}
        {progress !== undefined && (
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        <div className="text-xs text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  )
}

function Usage({ label, value, reset }: { label: string; value?: number; reset?: string | null }) {
  const pct = value == null ? null : Math.round(value * 100)
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono text-foreground">{pct ?? "—"}%</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", (pct ?? 0) >= 85 ? "bg-red-400" : (pct ?? 0) >= 60 ? "bg-amber-400" : "bg-primary")} style={{ width: `${pct ?? 0}%` }} />
      </div>
      <div className="text-muted-foreground">сброс {fmtIn(reset || null)}</div>
    </div>
  )
}

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
