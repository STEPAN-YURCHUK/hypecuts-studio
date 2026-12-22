"use client"

import { useState } from "react"
import { Loader2, Radar } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NumberStepper } from "@/components/number-stepper"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type ScoutTarget } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Ручной запуск Scout с подсказками (крон сам запускает его в 10:00 и 18:00 по всем активным источникам). */
export function RunScoutDialog({
  onStarted,
  only,
  trigger,
}: {
  onStarted: () => void
  /** Запуск с карточки источника — сразу выбран только он. */
  only?: number
  trigger?: (open: () => void) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const targets = useApi<ScoutTarget[]>(open ? "/scout/targets" : null, { refreshInterval: 0 })
  const active = (targets.data || []).filter((t) => t.active)
  const [picked, setPicked] = useState<number[] | null>(only ? [only] : null)
  const selected = picked ?? active.map((t) => t.id)
  const [periodDays, setPeriodDays] = useState<number | null>(3)
  const [count, setCount] = useState<number | null>(null)
  const [idea, setIdea] = useState("")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)

  const toggle = (id: number) => setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  const submit = async () => {
    setBusy(true)
    try {
      const run = await api.runScout({
        targetIds: selected,
        periodDays: periodDays || 3,
        ...(count ? { count } : {}),
        ...(idea.trim() ? { idea: idea.trim() } : {}),
        ...(url.trim() ? { url: url.trim() } : {}),
      })
      toast.success(`Scout #${run.id} ищет — результат появится в «Последних поисках» через пару минут`)
      setOpen(false)
      onStarted()
    } catch (error) {
      const message = error instanceof ApiError ? humanScoutError(error) : "Бэк не отвечает"
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Radar /> Найти сейчас
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Найти клипы сейчас</DialogTitle>
            <DialogDescription>
              Scout и так ищет сам в 10:00 и 18:00. Здесь — внеочередной поиск. Всё необязательно: без количества ищет минимум 3 (можно до 15).
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>Где искать</Label>
              <div className="flex flex-wrap gap-2">
                {!targets.data && <span className="text-xs text-muted-foreground">Загружаю источники…</span>}
                {active.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggle(t.id)}
                    className={cn(
                      "rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset transition-colors",
                      selected.includes(t.id) ? "bg-primary/15 text-primary ring-primary/40" : "text-muted-foreground ring-border",
                    )}
                  >
                    {t.kind === "GAME" ? "🎮 " : ""}
                    {t.title}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              {/* Подсказки — общей строкой под обоими полями, чтобы поля стояли ровно */}
              <div className="grid grid-cols-2 items-start gap-3">
                <div className="grid gap-1.5">
                  <Label>Свежесть</Label>
                  <NumberStepper
                    value={periodDays}
                    onChange={(v) => setPeriodDays(v ?? 3)}
                    min={1}
                    max={365}
                    presets={[1, 3, 7, 30, 365]}
                    format={(n) => (n === 365 ? "год" : `${n} д`)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label>Сколько кандидатов</Label>
                  <NumberStepper value={count} onChange={setCount} min={1} max={15} presets={[3, 5, 10, 15]} autoLabel="авто (3–5)" />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">Свежесть — до 365 дней: больше 31 — клипы Twitch за всё время, у стримеров не больше 6 последних эфиров. Кандидатов — до 15 за раз.</p>
            </div>
            <div className="grid gap-1.5">
              <Label>Идея</Label>
              <Textarea value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Например: ищи смешные моменты с тиммейтами, без лоадаутов" className="min-h-16" />
            </div>
            <div className="grid gap-1.5">
              <Label>Или конкретный момент — ссылка на клип Twitch / VOD с ?t=</Label>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.twitch.tv/joewo/clip/…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={busy || (!selected.length && !url.trim())}>
              {busy ? <Loader2 className="animate-spin" /> : <Radar />} Искать
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

const FIELD: Record<string, string> = { periodDays: "Свежесть", count: "Сколько кандидатов", idea: "Идея", url: "Ссылка", targetIds: "Где искать" }

/** Ошибка бэка → по-человечески: «Свежесть: не больше 365». */
function humanScoutError(error: ApiError) {
  if (error.fields.length) {
    return error.fields
      .map((f) => {
        const c = Object.keys(f.constraints || {})[0]
        const limit = f.property === "periodDays" ? (c === "max" ? "не больше 365 дней" : "от 1 дня") : f.property === "count" ? "от 1 до 15" : c === "max_length" ? "слишком длинно" : "неверное значение"
        return `${FIELD[f.property] || f.property}: ${limit}`
      })
      .join("; ")
  }
  return error.message.replace(/^scout_bad_link:/, "Ссылка: ")
}
