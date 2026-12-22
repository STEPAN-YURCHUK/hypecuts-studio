"use client"

import { Fragment, useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Pill } from "@/components/pill"
import { RunStatus } from "@/components/run-status"
import { useApi } from "@/hooks/use-api"
import type { AgentRun, Paged } from "@/lib/api"
import { fmtAgo, fmtDateTime, fmtDuration, fmtModel, fmtTokens, MODEL_TONE } from "@/lib/format"
import { cn } from "@/lib/utils"

const AGENTS = ["ALL", "SCOUT", "EDITOR", "PUBLISHER", "ANALYST", "GUARDIAN", "SYSTEM"] as const
const STATUSES = [
  ["all", "Все"],
  ["failed", "С ошибкой"],
  ["ok", "Успешные"],
  ["running", "Идут сейчас"],
] as const
const MODELS = [
  ["", "Любая модель"],
  ["fable", "Fable"],
  ["opus", "Opus"],
  ["sonnet", "Sonnet"],
  ["haiku", "Haiku"],
] as const

type Counts = { all: number; ok: number; failed: number; running: number }

const agentLabel = (a: string) => (a === "ALL" ? "Все агенты" : a === "SYSTEM" ? "Служебные" : a.charAt(0) + a.slice(1).toLowerCase())
const tokens = (run: AgentRun) =>
  run.usage ? fmtTokens((run.usage.input_tokens || 0) + (run.usage.cache_creation_input_tokens || 0) + (run.usage.cache_read_input_tokens || 0) + (run.usage.output_tokens || 0)) : "—"

/** Журнал запусков агентов: фильтры по статусу, агенту, модели; таблица на компьютере, карточки на телефоне. */
export function RunsJournal() {
  const [agent, setAgent] = useState<(typeof AGENTS)[number]>("ALL")
  const [status, setStatus] = useState<(typeof STATUSES)[number][0]>("all")
  const [model, setModel] = useState<(typeof MODELS)[number][0]>("")
  const [open, setOpen] = useState<number | null>(null)

  const q = new URLSearchParams({ limit: "100" })
  if (agent !== "ALL") q.set("agent", agent)
  if (status !== "all") q.set("status", status)
  if (model) q.set("model", model)
  const { data } = useApi<Paged<AgentRun> & { counts: Counts }>(`/agent-runs?${q}`)
  const toggle = (id: number) => setOpen(open === id ? null : id)

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Журнал запусков</h2>

      <div className="mb-4 grid gap-2">
        {/* Статус — главный фильтр: чипы со счётчиками */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0">
          {STATUSES.map(([v, label]) => {
            const n = data?.counts?.[v]
            return (
              <button
                key={v}
                type="button"
                onClick={() => setStatus(v)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset transition-colors",
                  status === v ? (v === "failed" ? "bg-red-500/15 text-red-300 ring-red-400/40" : "bg-primary/15 text-primary ring-primary/40") : "text-muted-foreground ring-border",
                )}
              >
                {label}
                {n != null && <span className={cn("ml-1.5 font-mono text-xs", v === "failed" && n > 0 && status !== v && "text-red-300")}>{n}</span>}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={agent} onChange={(e) => setAgent(e.target.value as typeof agent)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            {AGENTS.map((a) => (
              <option key={a} value={a}>
                {agentLabel(a)}
              </option>
            ))}
          </select>
          <select value={model} onChange={(e) => setModel(e.target.value as typeof model)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            {MODELS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          {data && <span className="self-center text-xs text-muted-foreground">показано {data.items.length} из {data.total}</span>}
        </div>
      </div>

      {!data && <Skeleton className="h-64" />}
      {data?.items.length === 0 && <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Под фильтр ничего не подошло.</div>}

      {/* Телефон: карточки */}
      {data && data.items.length > 0 && (
        <div className="grid gap-2 lg:hidden">
          {data.items.map((run) => (
            <div key={run.id} className={cn("rounded-xl border bg-card", run.status === "FAILED" || run.status === "TIMEOUT" ? "border-red-400/30" : "border-border")}>
              <button type="button" onClick={() => toggle(run.id)} className="grid w-full gap-1.5 p-3 text-left">
                <div className="flex items-center gap-2">
                  <RunStatus status={run.status} />
                  <span className="font-semibold">{agentLabel(run.agent)}</span>
                  {run.model && <Pill tone={MODEL_TONE(run.model)}>{fmtModel(run.model)}</Pill>}
                  <span className="ml-auto text-xs text-muted-foreground">{fmtAgo(run.startedAt)}</span>
                </div>
                <div className="line-clamp-2 text-xs text-muted-foreground">{run.prompt.split("\n")[0]}</div>
                <div className="flex flex-wrap gap-x-3 font-mono text-[11px] text-muted-foreground">
                  <span>#{run.id}</span>
                  {run.entityType && (
                    <span>
                      {run.entityType}
                      {run.entityId ? ` #${run.entityId}` : ""}
                    </span>
                  )}
                  <span>{fmtDuration(run.durationMs)}</span>
                  <span>{tokens(run)} ток.</span>
                  {run.costUsd && <span>${Number(run.costUsd).toFixed(3)}</span>}
                </div>
                {run.error && <div className="line-clamp-2 text-xs text-red-300">{run.error}</div>}
              </button>
              {open === run.id && (
                <div className="grid gap-3 border-t border-border p-3">
                  <Block title="Промпт">{run.prompt}</Block>
                  <Block title={run.error ? "Ошибка" : "Ответ"} danger={Boolean(run.error)}>
                    {run.error || JSON.stringify(run.result, null, 2)}
                  </Block>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Компьютер: таблица */}
      {data && data.items.length > 0 && (
        <div className="hidden rounded-xl border border-border lg:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead className="w-16">#</TableHead>
                <TableHead className="w-28">Агент</TableHead>
                <TableHead className="w-24">Модель</TableHead>
                <TableHead>Задача</TableHead>
                <TableHead className="w-24">Объект</TableHead>
                <TableHead className="w-20 text-right">Ходов</TableHead>
                <TableHead className="w-24 text-right">Токены</TableHead>
                <TableHead className="w-20 text-right">Время</TableHead>
                <TableHead className="w-20 text-right">$</TableHead>
                <TableHead className="w-32 text-right">Когда</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((run) => (
                <Fragment key={run.id}>
                  <TableRow className="cursor-pointer" onClick={() => toggle(run.id)}>
                    <TableCell>{open === run.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{run.id}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <RunStatus status={run.status} />
                        <span className="font-semibold">{run.agent}</span>
                      </div>
                    </TableCell>
                    <TableCell>{run.model ? <Pill tone={MODEL_TONE(run.model)}>{fmtModel(run.model)}</Pill> : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="max-w-0 truncate text-muted-foreground">{run.prompt.split("\n")[0]}</TableCell>
                    <TableCell>
                      {run.entityType && (
                        <Pill tone="muted">
                          {run.entityType}
                          {run.entityId ? ` #${run.entityId}` : ""}
                        </Pill>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{run.numTurns ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono text-xs" title="контекст + ответ">
                      {tokens(run)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{fmtDuration(run.durationMs)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{run.costUsd ? Number(run.costUsd).toFixed(3) : "—"}</TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground" title={fmtDateTime(run.startedAt)}>
                      {fmtAgo(run.startedAt)}
                    </TableCell>
                  </TableRow>
                  {open === run.id && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={11} className="bg-background/50 p-4 whitespace-normal">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <Block title="Промпт">{run.prompt}</Block>
                          <Block title={run.error ? "Ошибка" : "Ответ"} danger={Boolean(run.error)}>
                            {run.error || JSON.stringify(run.result, null, 2)}
                          </Block>
                        </div>
                        <div className="mt-2 font-mono text-[11px] text-muted-foreground">
                          session {run.sessionId} · job {run.jobId || "—"}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}

function Block({ title, children, danger }: { title: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <pre
        className={`max-h-80 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap ${danger ? "border-red-400/30 bg-red-500/10 text-red-200" : "border-border bg-card"}`}
      >
        {children}
      </pre>
    </div>
  )
}
