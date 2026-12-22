"use client"

import Link from "next/link"
import { Bot, Check, ChevronRight, Download, Eye, FileImage, Loader2, ScanFace, Search, Sparkles, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Pill } from "@/components/pill"
import type { AgentRunTrace, AgentStep, PickTrace } from "@/lib/api"
import { CLIP_STATUS, EDITOR_STAGE, fmtDuration, fmtModel, fmtTime } from "@/lib/format"

/** Что за задача у запуска агента — по-человечески. */
const TASK_LABEL: Record<string, string> = {
  pick: "Scout выбирает моменты",
  decide: "Editor смотрит окно и выбирает клип",
  check: "Editor проверяет готовый клип",
  redo: "Editor переделывает по комментарию",
  campaign_montage: "Editor собирает монтаж кампании",
  question: "Editor отвечает на вопрос",
}

/** Где сейчас момент — коротко, для правой колонки строки. */
export function pickNow(t: PickTrace | undefined): { text: string; tone: "muted" | "ok" | "danger" | "info"; live: boolean } | null {
  if (!t) return null
  const running = t.agentRuns.find((r) => r.status === "RUNNING")
  if (running) return { text: `${running.agent === "EDITOR" ? "Editor" : running.agent} думает…`, tone: "info", live: true }
  if (t.clip) {
    const c = t.clip
    if (c.status === "IN_REVIEW") return { text: "на модерации", tone: "ok", live: false }
    if (c.status === "DISCARDED") return { text: "отбракован", tone: "danger", live: false }
    if (["FOUND", "RENDERED", "REJECTED"].includes(c.status)) return { text: EDITOR_STAGE[c.editorStage || ""] || "в работе", tone: "info", live: true }
    return { text: CLIP_STATUS[c.status as keyof typeof CLIP_STATUS]?.label?.toLowerCase() || c.status, tone: "muted", live: false }
  }
  if (t.stage === "downloading") return { text: "скачивает окно…", tone: "info", live: true }
  if (t.stage === "cam") return { text: "ищет вебку…", tone: "info", live: true }
  return null
}

/** Чем кончилось — одной-двумя строками, видно без раскрытия. */
export function PickOutcome({ trace, backup }: { trace?: PickTrace; backup?: boolean }) {
  if (backup) return <Outcome tone="muted">Запасной: нужное число клипов уже набрали из моментов выше — этот не понадобился.</Outcome>
  if (!trace) return null
  const c = trace.clip
  const decide = [...trace.agentRuns].reverse().find((r) => r.result?.decision || r.result?.ok !== undefined)
  if (c?.status === "DISCARDED") {
    const why = decide?.result?.reason || c.agentNotes?.replace(/^🗑\s*Отбраковано\.?\s*/, "") || "причина не записана"
    return <Outcome tone="danger" label="Editor отбраковал">{why.split(/\salt:/)[0].replace(/^(?:🗑\s*)?Отбраковано\.?\s*/u, "")}</Outcome>
  }
  if (c?.status === "IN_REVIEW")
    return (
      <Outcome tone="ok" label="Ждёт тебя на модерации">
        «{c.hook1}» / «{c.hook2}»{c.lengthSec ? ` · ${c.lengthSec} с` : ""}
        {decide?.result?.reason ? ` — ${decide.result.reason.split(/\salt:/)[0]}` : ""}
      </Outcome>
    )
  if (c && ["APPROVED", "SCHEDULED", "POSTED", "MEASURED"].includes(c.status))
    return <Outcome tone="ok" label={CLIP_STATUS[c.status as keyof typeof CLIP_STATUS]?.label}>«{c.hook1}» / «{c.hook2}»</Outcome>
  if (trace.stage === "failed" || (trace.error && !c)) return <Outcome tone="danger" label="Не получилось">{humanPickError(trace.error || "")}</Outcome>
  const failedRun = trace.agentRuns.find((r) => ["FAILED", "TIMEOUT"].includes(r.status))
  if (failedRun && c && !["IN_REVIEW", "DISCARDED"].includes(c.status)) return <Outcome tone="danger" label="Агент упал">{failedRun.error}</Outcome>
  return null
}

/** Ошибки скачивания/подготовки — по-человечески. */
export function humanPickError(e: string) {
  if (/beyond the end|is empty/.test(e)) return "Этот кусок эфира скачать нельзя: запись короче или ещё дописывается."
  if (/no webcam|no "no webcam" design/.test(e)) return "В окне не нашлась вебка стримера, а дизайна «без вебки» нет."
  if (/ffprobe|Invalid data/.test(e)) return "Скачался битый файл (сбой загрузки) — момент пропущен."
  if (/subscriber|sub-only|restricted|403/.test(e)) return "Запись доступна только подписчикам — скачать нельзя."
  return e
}

function Outcome({ tone, label, children }: { tone: "ok" | "danger" | "muted"; label?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "mt-1.5 rounded-md px-2 py-1.5",
        tone === "ok" ? "bg-emerald-500/10 text-emerald-100" : tone === "danger" ? "bg-red-500/10 text-red-100" : "bg-muted/60 text-muted-foreground",
      )}
    >
      {/* Обрезка — на внутреннем блоке: с padding line-clamp показывает кусок лишней строки */}
      <p className="line-clamp-4">
        {label && <b className="mr-1">{label}:</b>}
        {children}
      </p>
    </div>
  )
}

/** Лента по моменту: скачивание → клип → каждый запуск Editor с шагами и решением → итог. */
export function PickTimeline({ trace }: { trace: PickTrace }) {
  const c = trace.clip
  return (
    <ol className="mt-2 grid gap-1.5 border-l border-border pl-3">
      {trace.stage && (
        <Event icon={trace.stage === "failed" ? X : Download} tone={trace.stage === "failed" ? "danger" : "muted"} time={trace.stageAt}>
          {trace.stage === "downloading" && "Скачивает окно эфира…"}
          {trace.stage === "cam" && "Скачал окно, ищет вебку стримера…"}
          {trace.stage === "done" && "Скачал окно и нашёл раскладку кадра"}
          {trace.stage === "failed" && <>Не получилось: <span className="text-red-300">{trace.error}</span></>}
        </Event>
      )}
      {c && (
        <Event icon={Sparkles} time={c.createdAt}>
          Завёл кандидата{" "}
          <Link href="/clips" className="font-semibold text-primary hover:underline">
            клип #{c.id}
          </Link>{" "}
          и отдал Editor
        </Event>
      )}
      {trace.agentRuns.map((r) => (
        <AgentRunBlock key={r.id} run={r} />
      ))}
      {c?.renderedAt && (
        <Event icon={FileImage} time={c.renderedAt}>
          Отрендерил клип{c.lengthSec ? ` · ${c.lengthSec} с` : ""}
        </Event>
      )}
      {c && c.status === "IN_REVIEW" && (
        <Event icon={Eye} tone="ok">
          Ждёт тебя на модерации: «{c.hook1}» / «{c.hook2}»
        </Event>
      )}
      {c && c.status === "DISCARDED" && (
        <Event icon={X} tone="danger">
          {trace.agentRuns.some((r) => r.result?.reason) ? "Отбракован — причина в решении Editor выше (раскрой)." : `Отбракован. ${c.agentNotes?.replace(/^🗑\s*Отбраковано\.?\s*/, "") || ""}`}
        </Event>
      )}
      {c && ["APPROVED", "SCHEDULED", "POSTED", "MEASURED"].includes(c.status) && (
        <Event icon={Check} tone="ok">
          {CLIP_STATUS[c.status as keyof typeof CLIP_STATUS]?.label || c.status}
        </Event>
      )}
    </ol>
  )
}

/** Один запуск агента: задача, статус, решение и шаги (что открывал, что писал). */
export function AgentRunBlock({ run, momentLabel }: { run: AgentRunTrace; momentLabel?: (id: string) => string }) {
  const live = run.status === "RUNNING"
  const failed = ["FAILED", "TIMEOUT"].includes(run.status)
  const res = run.result
  return (
    <li className="list-none">
      <details open={live} className="group/run rounded-lg bg-background/50 px-2.5 py-2">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5">
          <ChevronRight className="size-3 shrink-0 text-muted-foreground transition-transform group-open/run:rotate-90" />
          {live ? <Loader2 className="size-3.5 animate-spin text-sky-300" /> : <Bot className={cn("size-3.5", failed ? "text-red-300" : "text-muted-foreground")} />}
          <span className="font-semibold">{TASK_LABEL[run.task || ""] || `${run.agent} · ${run.task || "задача"}`}</span>
          {res?.picked !== undefined && (
            <span className="text-muted-foreground">
              — взял {res.picked}
              {res.skipped?.length ? `, отклонил ${res.skipped.length}` : ""}
            </span>
          )}
          <span className="text-muted-foreground">
            {fmtModel(run.model)} · {fmtTime(run.startedAt)}
            {run.durationMs ? ` · ${fmtDuration(run.durationMs)}` : ""}
          </span>
          {live && <Pill tone="info">работает</Pill>}
          {failed && <Pill tone="danger">упал</Pill>}
          {res?.decision === "discard" && <Pill tone="danger">отбраковал</Pill>}
          {res?.decision === "clip" && <Pill tone="ok">берёт</Pill>}
          {res?.ok === true && <Pill tone="ok">всё ок</Pill>}
          {res?.ok === false && <Pill tone="warn">нашёл проблемы</Pill>}
        </summary>

        {live && run.steps.length > 0 && (
          <p className="mt-1.5 text-sky-200">Сейчас: {stepText(run.steps[run.steps.length - 1])}</p>
        )}
        {res?.picked !== undefined && (
          <div className="mt-1.5 grid gap-1 rounded-md bg-muted/40 p-2">
            <div>
              Взял <b>{res.picked}</b>
              {res.skipped?.length ? (
                <>
                  , отклонил <b>{res.skipped.length}</b>:
                </>
              ) : null}
            </div>
            {res.skipped?.map((s) => (
              <div key={s.momentId} className="text-muted-foreground">
                <b className="font-semibold text-foreground/80">{momentLabel?.(s.momentId) || s.momentId}</b> — {s.reason}
              </div>
            ))}
          </div>
        )}
        {res && (res.hook1 || res.reason || res.issues) && (
          <div className="mt-1.5 grid gap-1 rounded-md bg-muted/40 p-2">
            {res.hook1 && (
              <div>
                Хук: <b>«{res.hook1}»</b> / «{res.hook2}»
                {res.startSec != null && <span className="text-muted-foreground"> · окно {res.startSec}–{Math.round((res.startSec + (res.lengthSec || 0)) * 10) / 10} с</span>}
              </div>
            )}
            {res.reason && <div className="whitespace-pre-line text-muted-foreground">{res.reason}</div>}
            {Array.isArray(res.issues) && res.issues.length > 0 && <div className="text-amber-200">Проблемы: {res.issues.join("; ")}</div>}
          </div>
        )}
        {failed && run.error && <p className="mt-1.5 text-red-300">{run.error}</p>}
        {run.steps.length > 0 && <StepList steps={run.steps} />}
        {!run.steps.length && !live && <p className="mt-1.5 text-muted-foreground">Шаги не записаны (запуск до 12.11).</p>}
      </details>
    </li>
  )
}

function StepList({ steps }: { steps: AgentStep[] }) {
  return (
    <ol className="mt-1.5 grid gap-0.5">
      {steps.map((s, i) => {
        const Icon = s.kind === "text" ? Bot : s.tool === "Read" ? (/\.(jpe?g|png)$/i.test(s.text) ? ScanFace : FileImage) : s.tool === "answer" ? Check : Search
        return (
          <li key={i} className="flex gap-2">
            <span className="w-10 shrink-0 text-right font-mono text-[10px] text-muted-foreground">{s.t.toFixed(0)} с</span>
            <Icon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
            <span className={cn("min-w-0 break-words", s.kind === "text" ? "italic" : "text-muted-foreground")}>{stepText(s)}</span>
          </li>
        )
      })}
    </ol>
  )
}

function stepText(s: AgentStep) {
  if (s.kind === "text") return `«${s.text}»`
  if (s.tool === "answer") return "отдал итоговое решение"
  if (s.tool === "Read") return /\.(jpe?g|png)$/i.test(s.text) ? `смотрит кадры ${s.text}` : `читает ${s.text}`
  return `${s.tool}: ${s.text}`
}

function Event({ icon: Icon, children, time, tone = "muted" }: { icon: typeof Bot; children: React.ReactNode; time?: string | null; tone?: "muted" | "ok" | "danger" }) {
  return (
    <li className="flex list-none gap-2">
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", tone === "ok" ? "text-emerald-300" : tone === "danger" ? "text-red-300" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1">
        {children}
        {time && <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">{fmtTime(time)}</span>}
      </span>
    </li>
  )
}
