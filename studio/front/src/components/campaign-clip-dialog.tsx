"use client"

import { useState } from "react"
import { Loader2, Megaphone } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import Link from "next/link"
import { api, ApiError, type Campaign } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Клип кампании по запросу (утром крон сам добирает по 3 на кампанию). */
export function CampaignClipDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false)
  const campaigns = useApi<Campaign[]>(open ? "/campaigns" : null, { refreshInterval: 0 })
  const [picked, setPicked] = useState<string | null>(null)
  const active = (campaigns.data || []).filter((c) => c.active)
  const key = picked || active[0]?.key || ""
  const [idea, setIdea] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      const clip = await api.produceCampaignClip(key, idea.trim() || undefined)
      toast.success(`Клип кампании #${clip.id} у Editor — монтаж появится на модерации через пару минут`)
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
      <Button variant="outline" onClick={() => setOpen(true)} title="Монтаж для платной кампании Content Rewards из её официального футажа">
        <Megaphone /> Клип кампании
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Клип кампании</DialogTitle>
            <DialogDescription>
              Клип для платной кампании Content Rewards: Editor сам соберёт монтаж из её официального футажа (3–6 сцен с подписями, хук, подпись к посту по правилам кампании). Публикация только днём, сабмит в Content Rewards — автоматически.
              Утром Studio и так добирает по несколько клипов на каждую активную кампанию — кнопка нужна, если хочешь клип прямо сейчас.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <Label>Кампания</Label>
                <Link href="/campaigns" className="text-xs text-primary hover:underline" onClick={() => setOpen(false)}>
                  управлять кампаниями →
                </Link>
              </div>
              {campaigns.data && !active.length && <p className="text-sm text-muted-foreground">Активных кампаний нет — добавь или включи на странице «Кампании».</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {active.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setPicked(c.key)}
                    className={cn(
                      "rounded-lg border p-3 text-left text-sm transition-colors",
                      key === c.key ? "border-primary bg-primary/10" : "border-border hover:bg-muted/40",
                    )}
                  >
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.layout === "split" ? "GOOD / EVIL" : "монтаж трейлера"} · {c.minSec}–{c.maxSec} с
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Идея (необязательно)</Label>
              <Textarea value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Например: только про новые гаджеты Season 1" className="min-h-16" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={busy || !key}>
              {busy ? <Loader2 className="animate-spin" /> : <Megaphone />} Сделать
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
