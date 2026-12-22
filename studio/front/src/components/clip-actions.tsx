"use client"

import { useState } from "react"
import { CalendarClock, CalendarX, Loader2, Trash2 } from "lucide-react"
import { PublishPlanDialog } from "@/components/publish-plan-dialog"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api, ApiError, type ClipStatus } from "@/lib/api"

const ERRORS: Record<string, string> = {
  clip_already_posted: "Клип уже вышел хотя бы на одной площадке — опубликованное не трогаем",
  clip_posted_cannot_delete: "Вышедший клип удалить нельзя",
  clip_not_found: "Клип уже удалён",
}

const explain = (error: unknown) => {
  if (!(error instanceof ApiError)) return "Бэк не отвечает"
  if (error.message.startsWith("clip_wrong_status")) return "Клип не в расписании"
  return ERRORS[error.message] || error.message
}

/**
 * «Снять с расписания» (→ на модерацию) и «Удалить». Посты, уже созданные в Posty, Studio удаляет там сам.
 * Удаление — необратимо, поэтому через подтверждение.
 */
export function ClipActions({
  clipId,
  status,
  unscheduling,
  onChange,
  compact,
}: {
  clipId: number
  status?: ClipStatus
  unscheduling?: string | null
  onChange: () => void
  compact?: boolean
}) {
  const [busy, setBusy] = useState<"unschedule" | "delete" | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [moving, setMoving] = useState(false)
  const canUnschedule = !status || status === "SCHEDULED" || status === "APPROVED"
  const canDelete = !status || !["POSTED", "MEASURED"].includes(status)

  if (unscheduling) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
        <Loader2 className="size-3.5 animate-spin" /> {unscheduling === "delete" ? "удаляется из Posty…" : unscheduling === "reschedule" ? "переносится…" : "снимается с Posty…"}
      </span>
    )
  }

  const run = async (kind: "unschedule" | "delete") => {
    setBusy(kind)
    try {
      const r = kind === "unschedule" ? await api.unscheduleClip(clipId) : await api.deleteClip(clipId)
      toast.success(
        r.pending
          ? kind === "unschedule"
            ? `Снимаю клип #${clipId} из Posty — вернётся на модерацию`
            : `Удаляю клип #${clipId} — сначала снимаю его из Posty`
          : kind === "unschedule"
            ? `Клип #${clipId} снят с расписания — он снова на модерации`
            : `Клип #${clipId} удалён`,
      )
      setConfirm(false)
      onChange()
    } catch (error) {
      toast.error(explain(error))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {canUnschedule && status && (
        <Button variant="ghost" size="xs" onClick={() => setMoving(true)} disabled={busy !== null} title="Поменять площадки или время выхода">
          <CalendarClock /> {compact ? "" : "Перенести"}
        </Button>
      )}
      {moving && <PublishPlanDialog clipId={clipId} mode="reschedule" open={moving} onOpenChange={setMoving} onDone={onChange} />}
      {canUnschedule && (
        <Button variant="ghost" size="xs" onClick={() => run("unschedule")} disabled={busy !== null} title="Снять с расписания — клип вернётся на модерацию">
          {busy === "unschedule" ? <Loader2 className="animate-spin" /> : <CalendarX />} {compact ? "" : "Снять"}
        </Button>
      )}
      {canDelete && (
        <Button variant="ghost" size="xs" className="text-red-300 hover:text-red-200" onClick={() => setConfirm(true)} disabled={busy !== null} title="Удалить клип">
          <Trash2 /> {compact ? "" : "Удалить"}
        </Button>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Удалить клип #{clipId}?</DialogTitle>
            <DialogDescription>
              Клип, его видео и рабочие файлы удалятся без возможности восстановления.
              {status === "SCHEDULED" ? " Посты, уже стоящие в Posty, Studio сначала снимет оттуда." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button variant="destructive" onClick={() => run("delete")} disabled={busy !== null}>
              {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />} Удалить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
