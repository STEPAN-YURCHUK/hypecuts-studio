"use client"

import { useState } from "react"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type SourceFile } from "@/lib/api"

const STREAMERS = ["JoeWo", "DiazBiffle"]
const GAMES = ["WARZONE", "DMZ"]

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

/** Кандидат для Editor вручную — пока нет Scout. Момент, хук и подпись агент выберет сам. */
export function NewCandidateDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false)
  const files = useApi<SourceFile[]>(open ? "/sources/files" : null, { refreshInterval: 0 })
  const [sourcePath, setSourcePath] = useState("")
  const [streamer, setStreamer] = useState(STREAMERS[0])
  const [game, setGame] = useState(GAMES[0])
  const [windowStart, setWindowStart] = useState("")
  const [windowLength, setWindowLength] = useState("")
  const [idea, setIdea] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      const clip = await api.createCandidate({
        sourcePath,
        streamer,
        game,
        ...(windowStart ? { windowStart: Number(windowStart) } : {}),
        ...(windowLength ? { windowLength: Number(windowLength) } : {}),
        ...(idea.trim() ? { idea: idea.trim() } : {}),
      })
      toast.success(`Кандидат #${clip.id} у Editor — клип появится на модерации через пару минут`)
      setOpen(false)
      setIdea("")
      onCreated()
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Бэк не отвечает")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} title="Клип из стрима: выбираешь запись в исходники/, Editor сам находит момент">
        <Sparkles /> Клип стримера
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Клип стримера</DialogTitle>
            <DialogDescription>
              Обычно это делает Scout сам (10:00 и 18:00). Здесь — вручную: выбери запись стрима из исходники/ и, по желанию, окно и подсказку. Editor сам найдёт момент, придумает хук и подпись, отрендерит и проверит.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>Исходник</Label>
              <select className={selectClass} value={sourcePath} onChange={(e) => setSourcePath(e.target.value)}>
                <option value="">{files.data ? "— выбери файл —" : "загружаю…"}</option>
                {files.data?.map((f) => (
                  <option key={f.path} value={f.path}>
                    {f.path.replace(/^исходники\//, "")} · {f.sizeMb} МБ
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Стример</Label>
                <select className={selectClass} value={streamer} onChange={(e) => setStreamer(e.target.value)}>
                  {STREAMERS.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Режим</Label>
                <select className={selectClass} value={game} onChange={(e) => setGame(e.target.value)}>
                  {GAMES.map((g) => <option key={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Начало окна, с</Label>
                <Input type="number" min={0} placeholder="0" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Длина окна, с</Label>
                <Input type="number" min={10} max={600} placeholder="весь файл, до 180" value={windowLength} onChange={(e) => setWindowLength(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Подсказка (необязательно)</Label>
              <Textarea value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Например: он орёт на тиммейта около 40-й секунды" className="min-h-16" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={!sourcePath || busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Отдать Editor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
