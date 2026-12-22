"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Send } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type ClipQuestion } from "@/lib/api"
import { fmtAgo } from "@/lib/format"

const SUGGESTIONS = ["Почему этот момент?", "Почему такой хук?", "Что было до и после?"]

/** Вопросы Editor'у по клипу: он отвечает, но ничего не меняет. */
export function ClipChat({ clipId }: { clipId: number }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const { data, mutate } = useApi<ClipQuestion[]>(`/clips/${clipId}/questions`, {
    // Пока ждём ответ — опрашиваем чаще
    refreshInterval: (latest) => (latest?.some((q) => q.status === "PENDING") ? 2500 : 15000),
  })
  const bottom = useRef<HTMLDivElement>(null)

  const lastStatus = data?.at(-1)?.status
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" })
  }, [data?.length, lastStatus])

  const send = async (question: string) => {
    if (question.trim().length < 2) return
    setBusy(true)
    try {
      await api.askClip(clipId, question.trim())
      setText("")
      mutate()
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Бэк не отвечает")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-2 rounded-lg border border-border/60 bg-background/40 p-2.5">
      <div className="max-h-72 space-y-2 overflow-y-auto pr-1 text-sm">
        {data?.length === 0 && <p className="text-xs text-muted-foreground">Спроси Editor что угодно про этот клип — он ответит, но ничего не поменяет.</p>}
        {data?.map((q) => (
          <div key={q.id} className="space-y-1.5">
            <div className="ml-8 rounded-lg rounded-br-sm bg-primary/15 px-3 py-2 text-foreground">
              {q.question}
              <div className="mt-0.5 text-right text-[10px] text-muted-foreground">
                {q.channel === "telegram" ? "из Telegram · " : ""}
                {fmtAgo(q.createdAt)}
              </div>
            </div>
            <div className="mr-8 whitespace-pre-line rounded-lg rounded-bl-sm bg-muted px-3 py-2 text-muted-foreground">
              {q.status === "PENDING" ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-3.5 animate-spin" /> Editor думает…
                </span>
              ) : (
                <>
                  <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-primary">Editor</span>
                  {q.answer}
                </>
              )}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      {!data?.length && (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              send(text)
            }
          }}
          placeholder="Вопрос Editor'у… (Enter — отправить)"
          className="min-h-10 text-sm"
        />
        <Button size="icon" onClick={() => send(text)} disabled={busy || text.trim().length < 2} aria-label="Отправить">
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
        </Button>
      </div>
    </div>
  )
}
