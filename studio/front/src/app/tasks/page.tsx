"use client"

import Link from "next/link"
import { AlertTriangle, CalendarClock, Clock, Loader2, Send } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { Hint } from "@/components/hint"
import { HINT } from "@/lib/hints"
import { useApi } from "@/hooks/use-api"
import { useNow } from "@/hooks/use-now"
import type { TaskJob, TasksOverview } from "@/lib/api"
import { PLATFORM, fmtDateTime, fmtTime } from "@/lib/format"

/** «через 2 ч 5 мин» / «5 мин назад» относительно now (чистый рендер). */
function rel(iso: string, now: number) {
  const m = Math.round((new Date(iso).getTime() - now) / 60000)
  const a = Math.abs(m)
  const txt = a < 1 ? "сейчас" : a < 60 ? `${a} мин` : a < 48 * 60 ? `${Math.floor(a / 60)} ч${a % 60 ? ` ${a % 60} мин` : ""}` : `${Math.round(a / 1440)} дн`
  if (a < 1) return txt
  return m > 0 ? `через ${txt}` : `${txt} назад`
}

const REF_LABEL: Record<string, string> = { clip: "клип", post: "пост", candidate: "кандидат", incident: "инцидент", question: "вопрос", campaign: "кампания" }

export default function TasksPage() {
  const { data } = useApi<TasksOverview>("/tasks", { refreshInterval: 10000 })
  const now = useNow(15_000)

  if (!data) {
    return (
      <>
        <PageHeader title="Задачи" />
        <Skeleton className="h-96" />
      </>
    )
  }

  // Очередь: однотипные отложенные джобы (проверки выхода и т.п.) сворачиваем
  const queuedGroups = Object.values(
    data.queued.reduce<Record<string, TaskJob[]>>((acc, j) => {
      ;(acc[j.name] ||= []).push(j)
      return acc
    }, {}),
  ).sort((a, b) => +new Date(a[0].runAt) - +new Date(b[0].runAt))

  const next = data.nextPublication

  return (
    <>
      <PageHeader
        title="Задачи"
        subtitle="Как работает Studio: что делают агенты прямо сейчас, что ждёт в очереди, когда следующие плановые запуски и что упало. Что и когда выходит — в «Календаре»."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="выполняется" value={data.running.length} tone={data.running.length ? "brand" : undefined} />
        <Kpi label="в очереди" value={data.queued.length} />
        <Link href="/calendar" className="rounded-xl transition hover:ring-1 hover:ring-primary/50">
          <Kpi label="следующая публикация →" value={next ? fmtTime(next.scheduledAt) : "—"} hint={next ? rel(next.scheduledAt, now) : undefined} />
        </Link>
        <Kpi label="ошибки за 3 дня" value={data.failed.length} tone={data.failed.length ? "danger" : undefined} />
      </div>

      {(data.running.length > 0 || data.crSubmits.length > 0) && (
        <Card className="mb-6 ring-1 ring-primary/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Loader2 className="size-4 animate-spin text-primary" /> Прямо сейчас
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {data.running.map((j) => (
              <JobRow key={`${j.queue}${j.id}`} job={j} now={now} right={j.processedOn ? `идёт ${rel(j.processedOn, now).replace(" назад", "")}` : "идёт"} />
            ))}
            {data.crSubmits.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <Send className="size-4 text-primary" />
                <span>Сабмит в Content Rewards</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${PLATFORM[s.platform].className}`}>{PLATFORM[s.platform].short}</span>
                <span className="text-muted-foreground">клип #{s.clipId}</span>
                {s.lastError && <span className="text-xs text-amber-300">{s.lastError}</span>}
                <span className="ml-auto text-xs text-muted-foreground">окно закроется {rel(s.deadline, now)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {next && (
          <Link href="/calendar" className="xl:col-span-2">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm transition hover:border-primary/50">
              <CalendarClock className="size-4 text-primary" />
              <span className="text-muted-foreground">Следующая публикация</span>
              <span className="font-mono font-semibold">{fmtDateTime(next.scheduledAt)}</span>
              <span className="flex gap-1">
                {next.platforms.map((p) => (
                  <span key={p} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${PLATFORM[p].className}`}>
                    {PLATFORM[p].short}
                  </span>
                ))}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <span className="text-muted-foreground">#{next.clipId}</span> {next.hook}
              </span>
              {next.crSubmit && (
                <Hint content={HINT.CR}>
                  <Pill tone="brand">CR после выхода</Pill>
                </Hint>
              )}
              <span className="text-xs text-primary">все публикации — в Календаре →</span>
            </div>
          </Link>
        )}

          <Card className="self-start">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="size-4" /> Расписание агентов
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1.5">
              {data.crons.map((c) => (
                <div key={c.name} className="grid grid-cols-[1fr_auto] gap-x-3 rounded-lg bg-muted/40 px-3 py-2 text-sm" title={c.detail}>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{c.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {c.who} · {c.detail}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm">{fmtTime(c.nextRunAt)}</div>
                    <div className="text-[11px] text-muted-foreground">{rel(c.nextRunAt, now)}</div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="self-start">
            <CardHeader>
              <CardTitle className="text-base">Очередь</CardTitle>
              <p className="text-xs text-muted-foreground">Агенты (Claude) — строго по одному; механика (рендер, сабмиты, статистика) — по две параллельно.</p>
            </CardHeader>
            <CardContent className="grid gap-1.5">
              {!queuedGroups.length && <p className="text-sm text-muted-foreground">Очередь пуста.</p>}
              {queuedGroups.map((g) => (
                <details key={g[0].name} className="group rounded-lg bg-muted/40 px-3 py-2 text-sm">
                  <summary className="flex cursor-pointer list-none items-center gap-2">
                    <Hint content={g[0].queue === "agent" ? HINT.QUEUE_AGENT : HINT.QUEUE_MECH}>
                      <Pill tone={g[0].queue === "agent" ? "brand" : "muted"}>{g[0].queue === "agent" ? "агент" : "механика"}</Pill>
                    </Hint>
                    <span className="min-w-0 flex-1 truncate">{g[0].label}</span>
                    {g.length > 1 && <span className="rounded-full bg-background px-2 text-xs">×{g.length}</span>}
                    <span className="text-xs text-muted-foreground">{g[0].state === "waiting" ? "ждёт очереди" : `${fmtTime(g[0].runAt)}, ${rel(g[0].runAt, now)}`}</span>
                  </summary>
                  <div className="mt-2 grid gap-1 border-t border-border pt-2">
                    {g.map((j) => (
                      <div key={j.id} className="flex gap-2 text-xs text-muted-foreground">
                        <span className="text-foreground">{j.ref ? `${REF_LABEL[j.ref.kind]} #${j.ref.id}` : j.id}</span>
                        {j.attemptsMade > 0 && <span className="text-amber-300">попытка {j.attemptsMade + 1}/{j.attempts}</span>}
                        <span className="ml-auto">{j.state === "waiting" ? "ждёт" : fmtDateTime(j.runAt)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </CardContent>
          </Card>

          {data.failed.length > 0 && (
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="size-4 text-red-300" /> Ошибки за 3 дня
                </CardTitle>
                <p className="text-xs text-muted-foreground">Задачи, которые упали после всех попыток. Важные Guardian разбирает сам.</p>
              </CardHeader>
              <CardContent className="grid gap-1.5">
                {data.failed.map((j) => (
                  <JobRow key={`${j.queue}${j.id}`} job={j} now={now} right={j.finishedOn ? rel(j.finishedOn, now) : ""} error />
                ))}
              </CardContent>
            </Card>
          )}
      </div>
    </>
  )
}

function JobRow({ job, right, error }: { job: TaskJob; now: number; right: string; error?: boolean }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Hint content={job.queue === "agent" ? HINT.QUEUE_AGENT : HINT.QUEUE_MECH}>
          <Pill tone={job.queue === "agent" ? "brand" : "muted"}>{job.queue === "agent" ? "агент" : "механика"}</Pill>
        </Hint>
        <span>{job.label}</span>
        {job.ref && (
          <span className="text-muted-foreground">
            {REF_LABEL[job.ref.kind]} #{job.ref.id}
          </span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{right}</span>
      </div>
      {error && job.failedReason && <div className="mt-1 line-clamp-2 font-mono text-[11px] text-red-300/80">{job.failedReason}</div>}
    </div>
  )
}

function Kpi({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: "brand" | "danger" }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${tone === "brand" ? "border-primary/50 bg-primary/10" : tone === "danger" ? "border-red-400/40 bg-red-500/10" : "border-border bg-card"}`}>
      <div className="-skew-x-12 font-display text-2xl font-black leading-none">{value}</div>
      <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        {label}
        {hint ? ` · ${hint}` : ""}
      </div>
    </div>
  )
}
