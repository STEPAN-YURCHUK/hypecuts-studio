"use client"

import { useState } from "react"
import { Check, Loader2, Sparkles, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type PlaybookEntry, type Proposal } from "@/lib/api"
import { fmtAgo } from "@/lib/format"

const KEY_LABEL: Record<string, string> = {
  editor_rules: "Правила Editor",
  scout_rules: "Правила Scout",
  publish_slots: "Слоты публикации",
  platform_rules: "Правила площадок",
  notes: "Заметки",
}

const PLATFORM_LABEL: Record<string, string> = { TIKTOK: "TikTok", INSTAGRAM: "Instagram", YOUTUBE: "YouTube" }

type PlatformRule = { maxPerDay?: number; slots?: string[]; excludeStreamers?: string[]; allowCampaigns?: boolean }

/** Правило площадки человеческими словами: «1 в день · без Swagg». */
const ruleText = (r: PlatformRule | null | undefined) => {
  if (!r || !Object.keys(r).length) return "без ограничений"
  const parts: string[] = []
  if (r.maxPerDay != null) parts.push(r.maxPerDay === 0 ? "пауза" : `максимум ${r.maxPerDay} в день`)
  if (r.slots?.length) parts.push(`только ${r.slots.join(", ")}`)
  if (r.excludeStreamers?.length) parts.push(`без ${r.excludeStreamers.join(", ")}`)
  if (r.allowCampaigns === false) parts.push("без кампаний")
  return parts.join(" · ")
}

/** Значение ключа playbook для показа. */
function PlaybookValue({ k, v }: { k: string; v: unknown }) {
  if (k === "platform_rules" && v && typeof v === "object" && !Array.isArray(v)) {
    return (
      <ul className="space-y-1 text-sm">
        {Object.entries(v as Record<string, PlatformRule>).map(([platform, rule]) => (
          <li key={platform}>
            <span className="font-semibold">{PLATFORM_LABEL[platform] || platform}:</span> {ruleText(rule)}
          </li>
        ))}
      </ul>
    )
  }
  if (Array.isArray(v))
    return (
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {v.map((x) => (
          <li key={String(x)}>{String(x)}</li>
        ))}
      </ul>
    )
  return <p className="text-sm">{String(v)}</p>
}

export default function IdeasPage() {
  const proposals = useApi<Proposal[]>("/proposals")
  const playbook = useApi<PlaybookEntry[]>("/playbook")
  const [running, setRunning] = useState(false)

  const refresh = () => {
    proposals.mutate()
    playbook.mutate()
  }

  const runAnalyst = async () => {
    setRunning(true)
    try {
      await api.runAnalyst()
      toast.success("Analyst запущен — идеи появятся здесь и в Telegram")
    } catch {
      toast.error("Бэк не отвечает")
    } finally {
      setRunning(false)
    }
  }

  const pending = proposals.data?.filter((p) => p.status === "PENDING") || []
  const decided = proposals.data?.filter((p) => p.status !== "PENDING") || []

  return (
    <>
      <PageHeader
        title="Идеи"
        subtitle="Analyst раз в 6 часов смотрит статистику и предлагает правила. Одобренное попадает в playbook — его читают Editor, Scout и планировщик."
        actions={
          <Button variant="outline" onClick={runAnalyst} disabled={running}>
            {running ? <Loader2 className="animate-spin" /> : <Sparkles />} Запустить Analyst
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Ждут решения</h2>
          {!proposals.data && <Skeleton className="h-40" />}
          {proposals.data && !pending.length && (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Новых идей нет</div>
          )}
          {pending.map((p) => (
            <ProposalCard key={p.id} proposal={p} onChange={refresh} />
          ))}

          {decided.length > 0 && <h2 className="mt-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Решённые</h2>}
          {decided.map((p) => (
            <ProposalCard key={p.id} proposal={p} onChange={refresh} />
          ))}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Playbook сейчас</h2>
          <Card>
            <CardContent className="grid gap-4">
              {!playbook.data && <Skeleton className="h-32" />}
              {playbook.data && !playbook.data.length && <p className="text-sm text-muted-foreground">Пусто — агенты работают по базовым правилам из CLAUDE.md и своих инструкций.</p>}
              {playbook.data?.map((e) => (
                <div key={e.key}>
                  <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {KEY_LABEL[e.key] || e.key} <span className="font-mono normal-case">v{e.version}</span>
                  </div>
                  {e.key === "notes" && <p className="mb-1 text-xs text-amber-300/80">Только для Analyst — система по заметкам ничего не делает</p>}
                  <PlaybookValue k={e.key} v={e.value} />
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      </div>
    </>
  )
}

function ProposalCard({ proposal: p, onChange }: { proposal: Proposal; onChange: () => void }) {
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [comment, setComment] = useState("")

  const act = async (kind: "approve" | "reject") => {
    setBusy(kind)
    try {
      if (kind === "approve") await api.approveProposal(p.id)
      else await api.rejectProposal(p.id, comment.trim() || undefined)
      toast.success(kind === "approve" ? "Добавлено в playbook" : "Отклонено — Analyst не будет это повторять")
      onChange()
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Бэк не отвечает")
    } finally {
      setBusy(null)
    }
  }

  const patch = Object.entries(p.playbookPatch || {}).filter(([, v]) => v != null && (!Array.isArray(v) || v.length))
  const notesOnly = patch.length > 0 && patch.every(([k]) => k === "notes")
  return (
    <Card className={p.status !== "PENDING" ? "opacity-70" : ""}>
      <CardHeader>
        <div className="flex items-start gap-2">
          <CardTitle className="flex-1 leading-snug">{p.title}</CardTitle>
          {p.status !== "PENDING" && <Pill tone={p.status === "APPROVED" ? "ok" : "muted"}>{p.status === "APPROVED" ? "в playbook" : "отклонено"}</Pill>}
          <span className="shrink-0 text-xs text-muted-foreground">{fmtAgo(p.createdAt)}</span>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="whitespace-pre-line">{p.text}</p>
        {p.evidence?.text && <p className="rounded-md border border-border/60 bg-background/40 p-2 font-mono text-xs text-muted-foreground">{p.evidence.text}</p>}
        {patch.length > 0 && (
          <div className="rounded-md border border-primary/25 bg-primary/5 p-2 text-xs">
            <div className="mb-1 font-semibold text-primary">Что изменится в playbook</div>
            {patch.map(([k, v]) => (
              <div key={k}>
                <span className="text-muted-foreground">{KEY_LABEL[k] || k}:</span>{" "}
                {k === "platform_rules" && v && typeof v === "object" && !Array.isArray(v)
                  ? Object.entries(v as Record<string, PlatformRule>).map(([pl, r]) => `${PLATFORM_LABEL[pl] || pl} — ${ruleText(r)}`).join("; ")
                  : Array.isArray(v)
                    ? v.join(" · ")
                    : String(v)}
              </div>
            ))}
          </div>
        )}
        {notesOnly && (
          <p className="rounded-md border border-amber-400/30 bg-amber-500/10 p-2 text-xs text-amber-200">
            Только заметка — система ничего не поменяет. Это наблюдение для Analyst, а не правило.
          </p>
        )}
        {p.decisionComment && <p className="text-xs text-muted-foreground">Комментарий: {p.decisionComment}</p>}
        {p.status === "PENDING" && !rejecting && (
          <div className="flex gap-2">
            <Button onClick={() => act("approve")} disabled={busy !== null} className="flex-1">
              {busy === "approve" ? <Loader2 className="animate-spin" /> : <Check />} В playbook
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)} disabled={busy !== null}>
              <X /> Нет
            </Button>
          </div>
        )}
        {rejecting && (
          <div className="grid gap-2">
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Почему нет (необязательно) — Analyst учтёт" className="min-h-14" />
            <div className="flex gap-2">
              <Button variant="destructive" onClick={() => act("reject")} disabled={busy !== null} className="flex-1">
                {busy === "reject" ? <Loader2 className="animate-spin" /> : <X />} Отклонить
              </Button>
              <Button variant="ghost" onClick={() => setRejecting(false)}>
                Отмена
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
