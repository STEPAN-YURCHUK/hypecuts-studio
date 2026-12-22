"use client"

import { useState } from "react"
import { Check, Loader2, MessageCircleQuestion, Pencil, RotateCcw, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Pill } from "@/components/pill"
import { ClipChat } from "@/components/clip-chat"
import { ClipActions } from "@/components/clip-actions"
import { DesignSelect } from "@/components/design-select"
import { PublishPlanDialog } from "@/components/publish-plan-dialog"
import { api, ApiError, type Clip } from "@/lib/api"
import { CLIP_STATUS, EDITOR_STAGE, fmtAgo } from "@/lib/format"

const ERRORS: Record<string, string> = {
  clip_not_found: "Клип не найден",
  not_valid_data: "Комментарий пустой или слишком длинный",
}

const explain = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.message.startsWith("clip_wrong_status")) return `Уже обработан (${error.message.split(":")[1]})`
    return ERRORS[error.message] || error.message
  }
  return "Бэк не отвечает"
}

/** Карточка клипа: вертикальный плеер, хук, параметры и кнопки модерации. */
export function ClipCard({ clip, onChange }: { clip: Clip; onChange: () => void }) {
  const [busy, setBusy] = useState<"approve" | "reject" | "save" | null>(null)
  const [editing, setEditing] = useState(false)
  const [chat, setChat] = useState(false)
  const [draft, setDraft] = useState({ hook1: "", hook2: "", caption: "", youtubeTitle: "" })
  const [rejecting, setRejecting] = useState(false)
  const [comment, setComment] = useState("")
  const status = CLIP_STATUS[clip.status]
  const duration = clip.meta?.render?.durationSec

  const working = ["FOUND", "RENDERED", "REJECTED"].includes(clip.status) && clip.meta?.editorStage
  const stage = working ? EDITOR_STAGE[clip.meta.editorStage] || clip.meta.editorStage : null

  const startEdit = () => {
    setDraft({ hook1: clip.hook1 || "", hook2: clip.hook2 || "", caption: clip.caption || "", youtubeTitle: clip.youtubeTitle || "" })
    setEditing(true)
  }

  const save = async () => {
    setBusy("save")
    try {
      const hookChanged = draft.hook1 !== clip.hook1 || draft.hook2 !== clip.hook2
      await api.updateClip(clip.id, draft)
      toast.success(hookChanged ? "Хук изменён — перерендер, клип вернётся на модерацию" : "Подпись сохранена")
      setEditing(false)
      onChange()
    } catch (error) {
      toast.error(explain(error))
    } finally {
      setBusy(null)
    }
  }

  const [planOpen, setPlanOpen] = useState(false)
  const approve = () => setPlanOpen(true)

  const reject = async () => {
    setBusy("reject")
    try {
      await api.rejectClip(clip.id, comment.trim())
      toast(`Клип #${clip.id} отправлен на переделку`)
      setRejecting(false)
      setComment("")
      onChange()
    } catch (error) {
      toast.error(explain(error))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="flex flex-row gap-0 overflow-hidden p-0">
      <div className="relative w-[200px] shrink-0 bg-black">
        {clip.filePath ? (
          <video
            key={`${clip.id}-${clip.revision}`}
            src={api.clipVideoUrl(clip.id, clip.revision)}
            controls
            preload="metadata"
            playsInline
            className="aspect-[9/16] h-full w-full object-contain"
          />
        ) : (
          <div className="grid aspect-[9/16] h-full place-items-center text-xs text-muted-foreground">
            {clip.status === "FAILED" ? "рендер упал" : clip.status !== "FOUND" && clip.status !== "RENDERED" ? "нет видеофайла" : (
              <span className="flex flex-col items-center gap-2 px-4 text-center">
                <Loader2 className="size-5 animate-spin text-primary" />
                {stage || "ещё рендерится…"}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          {editing ? (
            <div className="grid min-w-0 flex-1 gap-1.5">
              <Input value={draft.hook1} maxLength={40} onChange={(e) => setDraft({ ...draft, hook1: e.target.value })} className="font-black italic" />
              <Input value={draft.hook2} maxLength={60} onChange={(e) => setDraft({ ...draft, hook2: e.target.value })} className="font-bold italic text-primary" />
            </div>
          ) : (
            <div className="min-w-0">
              <div className="text-lg font-black italic leading-tight tracking-tight">{clip.hook1 || (clip.meta?.candidate ? "кандидат" : "—")}</div>
              <div className="text-sm font-bold italic leading-tight text-primary">{clip.hook2}</div>
            </div>
          )}
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Pill tone={status.tone}>{status.label}</Pill>
            {stage && <span className="text-[11px] text-muted-foreground">{stage}</span>}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Pill tone="muted">#{clip.id}</Pill>
          {clip.streamer && <Pill tone="muted">{clip.streamer}</Pill>}
          {clip.campaignKey && <Pill tone="warn">{clip.campaignKey}</Pill>}
          {clip.game && <Pill tone="brand">{clip.game}</Pill>}
          {duration && <Pill tone="muted">{Math.round(duration)} с</Pill>}
          {clip.revision > 0 && <Pill tone="info">ревизия {clip.revision}</Pill>}
        </div>

        {editing ? (
          <div className="grid gap-1.5">
            <Textarea value={draft.caption} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} className="min-h-16 text-xs" placeholder="Подпись TikTok / Instagram" />
            <Input value={draft.youtubeTitle} maxLength={100} onChange={(e) => setDraft({ ...draft, youtubeTitle: e.target.value })} className="text-xs" placeholder="Заголовок YouTube" />
          </div>
        ) : (
          (clip.caption || clip.youtubeTitle) && (
            <div className="grid gap-1 text-xs">
              {clip.caption && <p className="line-clamp-3 text-muted-foreground">📝 {clip.caption}</p>}
              {clip.youtubeTitle && <p className="truncate text-muted-foreground">▶️ {clip.youtubeTitle}</p>}
            </div>
          )
        )}
        {clip.agentNotes && (
          <p className="line-clamp-6 whitespace-pre-line rounded-md border border-border/60 bg-background/40 p-2 text-xs italic text-muted-foreground" title={clip.agentNotes}>
            🤖 {clip.agentNotes}
          </p>
        )}
        {clip.reviewComment && (
          <p className="rounded-md border border-red-400/30 bg-red-500/10 p-2 text-xs text-red-200">
            <RotateCcw className="mr-1 inline size-3" />
            {clip.reviewComment}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-2">
          {editing && (
            <div className="flex gap-2">
              <Button onClick={save} disabled={busy !== null} className="flex-1">
                {busy === "save" ? <Loader2 className="animate-spin" /> : <Check />} Сохранить
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Отмена
              </Button>
            </div>
          )}
          {clip.status === "IN_REVIEW" && !rejecting && !editing && (
            <div className="flex gap-2">
              <Button onClick={approve} disabled={busy !== null} className="flex-1">
                <Check /> Одобрить
              </Button>
              <PublishPlanDialog clipId={clip.id} mode="approve" open={planOpen} onOpenChange={setPlanOpen} onDone={onChange} />
              <Button variant="outline" size="icon" onClick={startEdit} disabled={busy !== null} title="Править хук и подпись">
                <Pencil />
              </Button>
              <Button variant="outline" onClick={() => setRejecting(true)} disabled={busy !== null}>
                <X /> Переделать
              </Button>
            </div>
          )}
          {rejecting && (
            <div className="flex flex-col gap-2">
              <Textarea
                autoFocus
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Что исправить: хук, момент, длина, субтитры…"
                className="min-h-20 text-sm"
              />
              <div className="flex gap-2">
                <Button variant="destructive" onClick={reject} disabled={busy !== null || comment.trim().length < 2} className="flex-1">
                  {busy === "reject" ? <Loader2 className="animate-spin" /> : <X />} На переделку
                </Button>
                <Button variant="ghost" onClick={() => setRejecting(false)}>
                  Отмена
                </Button>
              </div>
            </div>
          )}
          {clip.status === "IN_REVIEW" && clip.template === "STREAMER" && !clip.campaignKey && !editing && !rejecting && (
            <DesignSelect clipId={clip.id} designId={clip.designId} hasWebcam={Boolean((clip.meta?.layout as { cam?: string } | undefined)?.cam) || !clip.meta?.layout} onChange={onChange} />
          )}
          {chat && <ClipChat clipId={clip.id} />}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">обновлён {fmtAgo(clip.updatedAt)}</span>
            <div className="flex flex-wrap items-center justify-end gap-0.5">
              <ClipActions clipId={clip.id} status={clip.status} unscheduling={clip.meta?.unscheduling} onChange={onChange} />
              <Button variant="ghost" size="xs" onClick={() => setChat((v) => !v)}>
                <MessageCircleQuestion /> {chat ? "Скрыть" : "Спросить"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}
