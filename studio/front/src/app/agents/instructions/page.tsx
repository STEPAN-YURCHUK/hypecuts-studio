"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, History, Languages, Loader2, RotateCcw, Save, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type AgentInstruction, type AgentInstructionSummary } from "@/lib/api"
import { fmtDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

const ERRORS: Record<string, string> = {
  agent_instruction_changed: "Файл успели поменять (другая вкладка или агент-аналитик). Обнови страницу — твой текст скопируй заранее.",
  not_valid_data: "Слишком короткий текст — агент без инструкции работать не сможет.",
  agent_instruction_translate_failed: "Не получилось перевести — попробуй ещё раз.",
}
const human = (e: unknown) => (e instanceof ApiError ? ERRORS[e.message] || e.message : "Бэк не отвечает")

export default function AgentInstructionsPage() {
  const list = useApi<AgentInstructionSummary[]>("/agent-instructions", { refreshInterval: 0 })
  const [name, setName] = useState("scout")
  const item = useApi<AgentInstruction>(`/agent-instructions/${name}`, { refreshInterval: 0 })
  const [draft, setDraft] = useState<string | null>(null)
  const [view, setView] = useState<"edit" | "ru">("edit")
  const [ru, setRu] = useState<Record<string, string>>({})
  const [translating, setTranslating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState<{ id: string; savedAt: string; body: string } | null>(null)

  const data = item.data
  const text = draft ?? data?.body ?? ""
  const dirty = draft !== null && data && draft.trim() !== data.body.trim()

  // Несохранённые правки — предупреждаем при уходе со страницы
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    return () => window.removeEventListener("beforeunload", onUnload)
  }, [dirty])

  const pick = (next: string) => {
    if (next === name) return
    if (dirty && !confirm("Есть несохранённые правки — выбросить их?")) return
    setDraft(null)
    setName(next)
  }

  const save = async () => {
    if (!data || draft === null) return
    setSaving(true)
    try {
      const saved = await api.updateAgentInstruction(name, draft, data.updatedAt)
      await item.mutate(saved, false)
      setDraft(null)
      list.mutate()
      toast.success("Сохранено — агент возьмёт со следующего запуска")
    } catch (e) {
      toast.error(human(e))
    } finally {
      setSaving(false)
    }
  }

  const showRu = async () => {
    setView("ru")
    const key = `${name}:${data?.updatedAt}`
    if (ru[key]) return
    setTranslating(true)
    try {
      const r = await api.agentInstructionRu(name)
      setRu((m) => ({ ...m, [key]: r.body }))
    } catch (e) {
      toast.error(human(e))
      setView("edit")
    } finally {
      setTranslating(false)
    }
  }

  const openVersion = async (v: { id: string; savedAt: string }) => {
    try {
      const r = await api.agentInstructionVersion(name, v.id)
      setPreview({ ...v, body: r.body })
    } catch (e) {
      toast.error(human(e))
    }
  }

  const restore = async () => {
    if (!preview) return
    try {
      const saved = await api.restoreAgentInstruction(name, preview.id)
      await item.mutate(saved, false)
      setDraft(null)
      setPreview(null)
      list.mutate()
      toast.success("Откатил — текущая версия тоже осталась в истории")
    } catch (e) {
      toast.error(human(e))
    }
  }

  return (
    <>
      <PageHeader
        title="Инструкции агентов"
        subtitle="То, по чему работает каждый агент. Правка действует со следующего запуска, перезапуск не нужен. Можно писать по-русски — агенты поймут. Каждое сохранение кладёт прошлую версию в историю — всегда можно откатить."
        actions={
          <Link href="/agents" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> к агентам
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {!list.data && <Skeleton className="h-10 w-full" />}
        {list.data?.map((a) => (
          <button
            key={a.name}
            type="button"
            onClick={() => pick(a.name)}
            className={cn(
              "rounded-xl border px-3 py-2 text-left text-sm transition-colors",
              a.name === name ? "border-primary/60 bg-primary/10" : "border-border bg-card/60 hover:border-primary/30",
            )}
          >
            <div className="font-bold capitalize">{a.name}</div>
            <div className="text-[11px] text-muted-foreground">{a.label.split(" — ")[1]}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <Card>
          <CardContent className="grid gap-3">
            {!data && <Skeleton className="h-[60vh]" />}
            {data && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{data.label}</span>
                  {dirty && <Pill tone="warn">не сохранено</Pill>}
                  <span className="text-xs text-muted-foreground">изменён {fmtDateTime(data.updatedAt)}</span>
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" variant={view === "edit" ? "secondary" : "ghost"} onClick={() => setView("edit")}>
                      Текст (правка)
                    </Button>
                    <Button size="sm" variant={view === "ru" ? "secondary" : "ghost"} onClick={showRu} disabled={dirty}>
                      <Languages /> По-русски
                    </Button>
                  </div>
                </div>

                {view === "edit" ? (
                  <Textarea
                    value={text}
                    onChange={(e) => setDraft(e.target.value)}
                    spellCheck={false}
                    className="h-[65vh] resize-y font-mono text-[13px] leading-relaxed"
                  />
                ) : (
                  <div className="h-[65vh] overflow-y-auto rounded-md border border-border bg-background/40 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {translating ? (
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" /> Перевожу (~20 с, потом из кэша)…
                      </span>
                    ) : (
                      ru[`${name}:${data.updatedAt}`]
                    )}
                    {!translating && (
                      <p className="mt-4 border-t border-border pt-2 text-xs text-muted-foreground">
                        Это перевод для чтения. Править — во вкладке «Текст»; можно дописывать по-русски.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={save} disabled={!dirty || saving}>
                    {saving ? <Loader2 className="animate-spin" /> : <Save />} Сохранить
                  </Button>
                  <Button variant="ghost" onClick={() => setDraft(null)} disabled={!dirty}>
                    <Undo2 /> Отменить правки
                  </Button>
                  <span className="text-xs text-muted-foreground">{text.length} символов</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="grid gap-2">
            <div className="flex items-center gap-2 font-bold">
              <History className="size-4 text-primary" /> История
            </div>
            {!data?.versions.length && <p className="text-xs text-muted-foreground">Пока не правили с дашборда — первая правка сохранит текущую версию сюда.</p>}
            {data?.versions.map((v) => (
              <button key={v.id} type="button" onClick={() => openVersion(v)} className="rounded-md bg-muted/40 px-2.5 py-1.5 text-left text-xs hover:bg-muted">
                версия до правки · {fmtDateTime(v.savedAt)}
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(preview)} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Версия от {preview && fmtDateTime(preview.savedAt)}</DialogTitle>
            <DialogDescription>Так инструкция выглядела до правки в это время. Откат сохранит текущую версию в историю.</DialogDescription>
          </DialogHeader>
          <pre className="max-h-[55vh] overflow-y-auto rounded-md bg-background/60 p-3 font-mono text-xs whitespace-pre-wrap">{preview?.body}</pre>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Закрыть
            </Button>
            <Button onClick={restore}>
              <RotateCcw /> Откатить к этой версии
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
