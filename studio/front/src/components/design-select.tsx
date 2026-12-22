"use client"

import { useState } from "react"
import { Loader2, Palette } from "lucide-react"
import { toast } from "sonner"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Design } from "@/lib/api"

/** Дизайн оболочки клипа на модерации: смена → перерендер (без проверки агентом). */
export function DesignSelect({ clipId, designId, hasWebcam, onChange }: { clipId: number; designId: number | null | undefined; hasWebcam: boolean; onChange: () => void }) {
  const { data } = useApi<Design[]>("/designs", { refreshInterval: 0 })
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const current = designId ?? data.find((d) => d.builtin)?.id
  const options = data.filter((d) => hasWebcam || !d.needsWebcam)

  const pick = async (id: number) => {
    if (id === current) return
    setBusy(true)
    try {
      await api.updateClip(clipId, { designId: id })
      toast.success("Перерисовываю клип в новом дизайне — минута")
      onChange()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Бэк не отвечает")
    } finally {
      setBusy(false)
    }
  }

  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Оболочка клипа: фон, вебка, панель. Смена — перерендер.">
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Palette className="size-3.5" />}
      <select value={current} onChange={(e) => pick(Number(e.target.value))} disabled={busy} className="h-7 max-w-44 rounded-md border border-input bg-transparent px-1.5 text-xs text-foreground">
        {options.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  )
}
