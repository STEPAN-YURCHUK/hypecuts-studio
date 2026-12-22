"use client"

import { useState } from "react"
import { Loader2, Play, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, type GuardianSettings, type Incident } from "@/lib/api"
import { fmtAgo, fmtDateTime, fmtIn, type Tone } from "@/lib/format"
import { cn } from "@/lib/utils"

const STATUS: Record<Incident["status"], { label: string; tone: Tone }> = {
  OPEN: { label: "разбирает", tone: "info" },
  WAITING: { label: "ждёт", tone: "info" },
  FIXED: { label: "починил сам", tone: "ok" },
  ESCALATED: { label: "нужен ты", tone: "warn" },
  RESOLVED: { label: "закрыт", tone: "muted" },
}

const ACTION: Record<string, string> = {
  reschedule: "перенёс на новый слот",
  retry_step: "перезапустил шаг",
  run_scout: "запустил Scout",
  pause_agents: "пауза Scout/Analyst",
  reedit_clip: "перемонтаж",
  wait: "ждать",
  notify_appeal: "апелляция",
  accept: "закрыл: сделать нечего",
  ask_human: "спросить тебя",
}

/** Инциденты Guardian и его режим: чинит сам / только сообщает. */
export function GuardianPanel() {
  const settings = useApi<GuardianSettings>("/guardian/settings", { refreshInterval: 15000 })
  const incidents = useApi<Incident[]>("/guardian/incidents", { refreshInterval: 10000 })
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      settings.mutate()
      incidents.mutate()
    } catch {
      toast.error("Бэк не отвечает")
    } finally {
      setBusy(null)
    }
  }

  const mode = settings.data?.mode
  const needYou = incidents.data?.filter((i) => i.status === "ESCALATED").length || 0

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <CardTitle>Guardian · инциденты</CardTitle>
          {needYou > 0 && <Pill tone="warn">ждут тебя: {needYou}</Pill>}
          <div className="ml-auto flex items-center gap-2">
            {settings.data?.agentsPaused && (
              <Button variant="ghost" size="sm" onClick={() => run("resume", api.resumeAgents, "Пауза снята")} disabled={busy !== null}>
                Scout/Analyst на паузе {fmtIn(settings.data.agentsPaused.until)} · снять
              </Button>
            )}
            <div className="flex rounded-lg border border-border p-0.5 text-xs">
              {(["auto", "notify"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => run("mode", () => api.guardianMode(m), m === "auto" ? "Guardian чинит сам" : "Guardian только сообщает")}
                  className={cn("rounded-md px-2.5 py-1 font-semibold transition-colors", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {m === "auto" ? "Чинит сам" : "Только сообщает"}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => run("scan", api.guardianScan, "Проверка запущена")} disabled={busy !== null}>
              {busy === "scan" ? <Loader2 className="animate-spin" /> : <Play />} Проверить сейчас
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-2">
        {!incidents.data && <Skeleton className="h-24" />}
        {incidents.data?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Проблем не найдено — всё работает.</p>}
        {incidents.data?.slice(0, 20).map((i) => (
          <div key={i.id} className={cn("rounded-lg border bg-background/40 p-3 text-sm", i.status === "ESCALATED" ? "border-amber-400/40" : "border-border/60")}>
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Pill>
              {i.severity === "critical" && <Pill tone="danger">важно</Pill>}
              <span className="font-semibold">{i.summary}</span>
              <span className="ml-auto text-xs text-muted-foreground" title={fmtDateTime(i.createdAt)}>
                {fmtAgo(i.createdAt)}
              </span>
            </div>
            {i.diagnosis && <p className="mt-1.5 text-xs text-muted-foreground">{i.diagnosis}</p>}
            {i.status === "ESCALATED" && (typeof i.actionResult?.appealText === "string" || typeof i.actionResult?.appealSteps === "string") && (
              <AppealBlock
                text={typeof i.actionResult.appealText === "string" ? i.actionResult.appealText : null}
                steps={typeof i.actionResult.appealSteps === "string" ? i.actionResult.appealSteps : null}
              />
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {i.action && <span>Действие: <span className="text-foreground">{ACTION[i.action] || i.action}</span></span>}
              {i.confidence != null && <span>уверенность {Math.round(i.confidence * 100)}%</span>}
              {i.actionResult?.newClipId != null && <span>новый клип #{String(i.actionResult.newClipId)}</span>}
              {typeof i.details?.url === "string" && (
                <a href={i.details.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  открыть пост
                </a>
              )}
              {i.status === "WAITING" && typeof i.details?.recheckAt === "string" && (
                <span>перепроверит {fmtIn(i.details.recheckAt)}</span>
              )}
              {["ESCALATED", "WAITING"].includes(i.status) && i.kind === "ZERO_VIEWS" && (
                <>
                  <Button
                    variant="outline"
                    size="xs"
                    className="ml-auto"
                    title="В приложении у поста плашка «Visibility restricted» — Guardian разберёт сразу (для кампании подготовит апелляцию)"
                    onClick={() => run(`x${i.id}`, () => api.confirmRestricted(i.id), "Guardian разбирает с этим фактом — ответ через минуту")}
                    disabled={busy !== null}
                  >
                    В приложении «Visibility restricted»
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => run(`d${i.id}`, () => api.redecideIncident(i.id), "Guardian разбирает заново")} disabled={busy !== null}>
                    Разобрать заново
                  </Button>
                </>
              )}
              {i.status === "ESCALATED" && (
                <Button variant="ghost" size="xs" className={i.kind === "ZERO_VIEWS" ? "" : "ml-auto"} onClick={() => run(`r${i.id}`, () => api.resolveIncident(i.id), "Закрыто")} disabled={busy !== null}>
                  Разобрался — закрыть
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** Апелляция: где подать и готовый текст с кнопкой «Скопировать». */
function AppealBlock({ text, steps }: { text: string | null; steps: string | null }) {
  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Текст апелляции скопирован")
    } catch {
      toast.error("Не удалось скопировать — выдели текст вручную")
    }
  }
  return (
    <div className="mt-2 grid gap-1.5 rounded-md border border-amber-400/30 bg-amber-400/5 p-2.5 text-xs">
      <div className="font-semibold text-amber-200">Подай апелляцию (меньше минуты в приложении)</div>
      {steps && <p className="text-muted-foreground">{steps}</p>}
      {text && (
        <div className="flex items-start gap-2">
          <p className="flex-1 rounded bg-background/60 p-2 font-mono text-[11px] leading-relaxed">{text}</p>
          <Button variant="outline" size="xs" onClick={copy}>
            Скопировать
          </Button>
        </div>
      )}
      <p className="text-muted-foreground">Подал — нажми «Разобрался — закрыть».</p>
    </div>
  )
}
