"use client"

import { useEffect, useState } from "react"
import { BarChart3, Clapperboard, Radar, Send, ShieldCheck } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Hint } from "@/components/hint"
import { Pill } from "@/components/pill"
import type { AgentCardData } from "@/lib/api"
import { fmtAgo, fmtDuration, fmtElapsed, fmtIn, fmtTokens, fmtModel, MODEL_TONE } from "@/lib/format"
import { cn } from "@/lib/utils"

const META: Record<AgentCardData["agent"], { title: string; role: string; icon: React.ComponentType<{ className?: string }> }> = {
  SCOUT: { title: "Scout", role: "ищет моменты в стримах", icon: Radar },
  EDITOR: { title: "Editor", role: "делает и проверяет клипы", icon: Clapperboard },
  PUBLISHER: { title: "Publisher", role: "Posty: заливка и статусы", icon: Send },
  ANALYST: { title: "Analyst", role: "статистика → идеи", icon: BarChart3 },
  GUARDIAN: { title: "Guardian", role: "следит и чинит сам", icon: ShieldCheck },
}

const JOB_LABEL: Record<string, string> = {
  SCOUT_DECIDE: "выбор моментов",
  EDITOR_DECIDE: "выбор момента",
  EDITOR_CHECK: "QA клипа",
  EDITOR_REDO: "переделка",
  PUBLISH_CLIP: "заливка в Posty",
  CHECK_PUBLISHED: "проверка выхода",
  POSTY_SYNC: "проверка выхода (пакетом)",
  CAMPAIGN_DECIDE: "монтаж кампании",
  CAMPAIGN_REDO: "переделка кампании",
  IMPORT_POSTY_HISTORY: "импорт истории",
  ANALYST_RUN: "анализ",
  GUARDIAN_DECIDE: "разбор инцидента",
  PING: "пинг",
}

export function AgentCard({ data }: { data: AgentCardData }) {
  const meta = META[data.agent]
  const Icon = meta.icon
  const [now, setNow] = useState(() => Date.now())

  // Живой таймер «сколько уже работает»
  useEffect(() => {
    if (data.state !== "running" && data.state !== "background") return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [data.state])

  const day = data.day
  return (
    <Card className={cn(data.state === "running" && "ring-1 ring-primary/50 shadow-[0_0_40px_-14px] shadow-primary/50")}>
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <span className={cn("grid size-8 place-items-center rounded-lg", data.state === "running" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
            <Icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <CardTitle className="leading-none">{meta.title}</CardTitle>
            <div className="mt-1 text-xs text-muted-foreground">{meta.role}</div>
          </div>
          <StateBadge state={data.state} />
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <div className="min-h-[44px] rounded-lg border border-border/60 bg-background/40 p-2.5 text-xs">
          {data.running ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-primary">Сейчас</span>
                {data.running.entityType && <span className="text-muted-foreground">{data.running.entityType} #{data.running.entityId}</span>}
                {data.running.model && <Pill tone={MODEL_TONE(data.running.model)}>{fmtModel(data.running.model)}</Pill>}
                <span className="ml-auto font-mono text-primary">{fmtElapsed(data.running.startedAt, now)}</span>
              </div>
              <div className="mt-1 line-clamp-2 text-muted-foreground">{data.running.task}</div>
            </>
          ) : data.background.length ? (
            <div className="grid gap-1">
              {data.background.slice(0, 3).map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className={cn("font-semibold", b.state === "active" ? "text-sky-300" : "text-muted-foreground")}>{b.state === "active" ? "В фоне" : "Дальше"}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{b.label}</span>
                  {b.entity && <span className="shrink-0 text-muted-foreground">{b.entity}</span>}
                  {b.state === "active" && b.startedAt && <span className="shrink-0 font-mono text-sky-300">{fmtElapsed(b.startedAt, now)}</span>}
                </div>
              ))}
              {data.background.length > 3 && <div className="text-muted-foreground">ещё {data.background.length - 3} в очереди</div>}
            </div>
          ) : data.last ? (
            <div className="text-muted-foreground">
              Последний запуск {fmtAgo(data.last.finishedAt || data.last.startedAt)}
              {data.last.status !== "SUCCEEDED" && <span className="text-red-300"> · {data.last.status}</span>}
            </div>
          ) : (
            <div className="text-muted-foreground">Ещё не запускался</div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Metric label="запусков 24ч" value={day ? `${day.runs}` : "0"} sub={day?.failed ? `${day.failed} упало` : day ? "без ошибок" : ""} danger={Boolean(day?.failed)} />
          <Metric label="токены 24ч" value={fmtTokens(day ? day.inputTokens + day.outputTokens : 0)} sub={day ? `${fmtTokens(day.outputTokens)} ответ` : ""} />
          <Metric label="ср. время" value={fmtDuration(day?.avgDurationMs ?? null)} sub={day ? `≈ $${day.costUsd.toFixed(2)}` : ""} />
        </div>

        <div className="grid gap-1.5 rounded-lg bg-muted/30 p-2.5 text-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Модели</div>
          {data.modelTasks.map((t) => {
            // Настройка — семейство (opus); версию берём из реальных запусков
            const actual = data.models.find((m) => m.model.toLowerCase().includes(t.model.toLowerCase()))?.model
            return (
              <div key={t.task} className="flex items-center gap-2">
                <Pill tone={MODEL_TONE(t.model)}>{fmtModel(actual || t.model)}</Pill>
                <span className="text-muted-foreground">{t.task}</span>
              </div>
            )
          })}
          {data.models.length > 0 && (
            <div className="text-[11px] text-muted-foreground">
              за 7 дней: {data.models.map((m) => `${fmtModel(m.model)} ×${m.runs}`).join(", ")}
            </div>
          )}
        </div>

        <div className="grid gap-1 text-xs text-muted-foreground">
          <div className="flex justify-between gap-2">
            <span>Очередь</span>
            <span className="text-foreground">
              {data.queue.waiting || data.queue.delayed ? `${data.queue.waiting} ждут · ${data.queue.delayed} отложено` : "пусто"}
            </span>
          </div>
          {data.queue.next.map((j) => (
            <div key={j.name + j.runAt} className="flex justify-between gap-2 pl-3">
              <span>· {JOB_LABEL[j.name] || j.name}</span>
              <span>{j.state === "delayed" ? fmtIn(j.runAt) : "следующая"}</span>
            </div>
          ))}
          <div className="flex justify-between gap-2">
            <span>Запуск</span>
            <span className="text-right text-foreground">
              {data.schedule.nextAt ? `${fmtIn(data.schedule.nextAt)} (${data.schedule.label})` : data.schedule.label}
            </span>
          </div>
          {data.week && (
            <div className="flex justify-between gap-2">
              <span>За 7 дней</span>
              <span className="text-foreground">
                {data.week.runs} запусков · {fmtTokens(data.week.inputTokens + data.week.outputTokens)} токенов
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function StateBadge({ state }: { state: AgentCardData["state"] }) {
  if (state === "running")
    return (
      <Pill tone="brand">
        <span className="size-1.5 animate-pulse rounded-full bg-primary" /> работает
      </Pill>
    )
  if (state === "background")
    return (
      <Hint content="Claude сейчас не думает, но идёт фоновая работа этого агента: скачивание, подготовка, рендер или сабмит">
        <Pill tone="info">
          <span className="size-1.5 animate-pulse rounded-full bg-sky-300" /> в фоне
        </Pill>
      </Hint>
    )
  if (state === "queued") return <Pill tone="info">в очереди</Pill>
  return <Pill tone="muted">ждёт</Pill>
}

function Metric({ label, value, sub, danger }: { label: string; value: string; sub: string; danger?: boolean }) {
  return (
    <div className="rounded-lg bg-muted/40 px-2 py-2">
      <div className="text-lg font-black italic leading-none tracking-tight">{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      {sub && <div className={cn("text-[10px]", danger ? "text-red-300" : "text-muted-foreground")}>{sub}</div>}
    </div>
  )
}
