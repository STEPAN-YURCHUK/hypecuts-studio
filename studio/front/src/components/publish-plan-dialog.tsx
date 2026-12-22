"use client"

import { useEffect, useMemo, useState } from "react"
import { CalendarClock, Check, Loader2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { api, ApiError, type Platform, type PublishOptions } from "@/lib/api"
import { cn } from "@/lib/utils"

const PLATFORM_LABEL: Record<Platform, string> = { TIKTOK: "TikTok", INSTAGRAM: "Instagram", YOUTUBE: "YouTube" }
const ORDER: Platform[] = ["TIKTOK", "INSTAGRAM", "YOUTUBE"]

const ERRORS: Record<string, string> = {
  publish_time_too_soon: "Слишком рано — Posty нужно время на заливку",
  publish_time_too_far: "Слишком далеко — расписание держим на 2 недели вперёд",
  publish_time_night: "Клипы кампаний выходят только днём",
  publish_time_busy: "Рядом уже стоит другой пост — между постами минимум час",
  publish_time_invalid: "Непонятное время",
  clip_not_found: "Клип не найден",
  not_valid_data: "Выбери хотя бы одну площадку",
}
const explain = (e: unknown) => {
  if (!(e instanceof ApiError)) return "Бэк не отвечает"
  if (e.message.startsWith("clip_wrong_status")) return `Клип уже в другом статусе (${e.message.split(":")[1]})`
  if (e.message.startsWith("platform_not_allowed")) return "Эту площадку для клипа выбрать нельзя (правила кампании)"
  return ERRORS[e.message] || e.message
}

/** ISO → "YYYY-MM-DDTHH:mm" в часовом поясе tz (для <input type="datetime-local">). */
const toLocalInput = (iso: string, tz: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** "YYYY-MM-DDTHH:mm" в поясе tz → ISO (UTC). */
const fromLocalInput = (value: string, tz: string) => {
  const guess = new Date(`${value}:00Z`)
  const shown = new Date(`${toLocalInput(guess.toISOString(), tz)}:00Z`)
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime())).toISOString()
}

const fmt = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("ru-RU", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))

/**
 * Одобрение (или перенос) с выбором площадок и времени. Время подставляется само — ближайший
 * свободный слот; его можно поменять. Без правки времени клип идёт в автослот.
 */
export function PublishPlanDialog({
  clipId,
  mode,
  open,
  onOpenChange,
  onDone,
}: {
  clipId: number
  mode: "approve" | "reschedule"
  open: boolean
  onOpenChange: (v: boolean) => void
  onDone: () => void
}) {
  const [opts, setOpts] = useState<PublishOptions | null>(null)
  const [platforms, setPlatforms] = useState<Platform[]>([])
  const [when, setWhen] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setOpts(null)
    api
      .publishOptions(clipId)
      .then((o) => {
        setOpts(o)
        setPlatforms(o.defaults)
        const start = o.current?.scheduledAt || o.suggestedAt
        setWhen(start ? toLocalInput(start, o.timeZone) : "")
      })
      .catch((e) => {
        toast.error(explain(e))
        onOpenChange(false)
      })
  }, [open, clipId, onOpenChange])

  const tz = opts?.timeZone || "Europe/Kiev"
  const pickedIso = when ? fromLocalInput(when, tz) : null
  const auto = Boolean(opts && mode === "approve" && opts.suggestedAt && pickedIso === new Date(opts.suggestedAt).toISOString())

  // Подсказка ещё до отправки: рядом другой пост / ночь для кампании / слишком рано
  const warning = useMemo(() => {
    if (!opts || !pickedIso) return null
    const t = new Date(pickedIso).getTime()
    if (t < Date.now() + opts.minLeadMin * 60_000) return `Нужно минимум ${opts.minLeadMin} мин до выхода`
    const near = opts.busy.find((b) => Math.abs(new Date(b).getTime() - t) < opts.minGapMin * 60_000)
    if (near) return `Рядом уже пост в ${fmt(near, tz)} — между постами минимум ${opts.minGapMin} мин`
    if (opts.campaign) {
      const hour = Number(when.slice(11, 13))
      if (hour < opts.campaign.hours.from || hour >= opts.campaign.hours.to)
        return `Кампания — только днём (${opts.campaign.hours.from}:00–${opts.campaign.hours.to}:00)`
    }
    return null
  }, [opts, pickedIso, when, tz])

  const toggle = (p: Platform) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))

  const submit = async () => {
    if (!opts) return
    setBusy(true)
    try {
      // Предложенный слот не фиксируем — планировщик сам возьмёт ближайший свободный
      const plan = { platforms, scheduledAt: auto ? null : pickedIso }
      if (mode === "approve") {
        await api.approveWithPlan(clipId, plan)
        toast.success(`Клип #${clipId} одобрен → ${platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}${pickedIso ? `, ${fmt(pickedIso, tz)}` : ""}`)
      } else {
        const r = await api.rescheduleClip(clipId, plan)
        toast.success(r.pending ? `Переношу клип #${clipId}: снимаю старые посты из Posty и ставлю заново` : `Клип #${clipId} перенесён`)
      }
      onOpenChange(false)
      onDone()
    } catch (e) {
      toast.error(explain(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === "approve" ? `Одобрить клип #${clipId}` : `Перенести клип #${clipId}`}</DialogTitle>
          <DialogDescription>
            Куда и когда выложить. Время подставлено само — ближайший свободный слот; можно поменять.
          </DialogDescription>
        </DialogHeader>

        {!opts && <Skeleton className="h-40" />}
        {opts && (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Площадки</Label>
              <div className="flex flex-wrap gap-2">
                {ORDER.map((p) => {
                  const allowed = opts.allowed.includes(p)
                  const on = platforms.includes(p)
                  return (
                    <button
                      key={p}
                      type="button"
                      disabled={!allowed}
                      onClick={() => toggle(p)}
                      title={allowed ? undefined : "Нельзя по правилам кампании"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                        on ? "border-primary/60 bg-primary/15 text-foreground" : "border-border bg-card/60 text-muted-foreground hover:border-primary/30",
                        !allowed && "cursor-not-allowed opacity-40 line-through",
                      )}
                    >
                      {on && <Check className="size-3.5 text-primary" />}
                      {PLATFORM_LABEL[p]}
                    </button>
                  )
                })}
              </div>
              {opts.playbookDrops?.length > 0 && (
                <p className="text-xs text-amber-300">
                  📘 Правила площадок: {opts.playbookDrops.map((d) => `${PLATFORM_LABEL[d.platform]} — ${d.reason}`).join("; ")}. Планировщик применит их при постановке.
                </p>
              )}
              {opts.campaign && <p className="text-xs text-muted-foreground">Кампания «{opts.campaign.name}»: только её площадки и только днём.</p>}
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`when-${clipId}`}>Когда (Киев)</Label>
              <div className="flex items-center gap-2">
                <Input id={`when-${clipId}`} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="flex-1" />
                {opts.suggestedAt && !auto && mode === "approve" && (
                  <Button variant="ghost" size="icon" title="Вернуть предложенное время" onClick={() => setWhen(toLocalInput(opts.suggestedAt!, tz))}>
                    <RotateCcw />
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {pickedIso ? fmt(pickedIso, tz) : "—"}
                {auto ? " · ближайший свободный слот" : ""}
                {opts.current ? ` · сейчас стоит на ${fmt(opts.current.scheduledAt, tz)}` : ""}
              </p>
              {warning && <p className="text-xs text-amber-300">{warning}</p>}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={!opts || busy || !platforms.length || !when || Boolean(warning)}>
            {busy ? <Loader2 className="animate-spin" /> : mode === "approve" ? <Check /> : <CalendarClock />}
            {mode === "approve" ? "Одобрить" : "Перенести"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
