"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Copy, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Hint } from "@/components/hint"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Design } from "@/lib/api"
import { cn } from "@/lib/utils"

export default function DesignsPage() {
  const router = useRouter()
  const { data, mutate } = useApi<Design[]>("/designs", { refreshInterval: 15000 })
  const [copyFrom, setCopyFrom] = useState<Design | null>(null)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    try {
      const d = await api.createDesign({ name: name.trim(), fromId: copyFrom?.id })
      router.push(`/designs/${d.id}`)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Бэк не отвечает")
      setBusy(false)
    }
  }

  const remove = async (d: Design) => {
    if (!confirm(`Удалить дизайн «${d.name}»? Клипы с ним вернутся к дизайну по умолчанию при следующем рендере.`)) return
    try {
      await api.deleteDesign(d.id)
      toast.success("Удалено")
      mutate()
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : ""
      toast.error(msg === "design_is_default" ? "Это дизайн по умолчанию — сначала назначь другой" : msg || "Бэк не отвечает")
    }
  }

  const openCopy = (d: Design | null) => {
    setCopyFrom(d)
    setName(d ? `${d.name} — копия` : "Новый дизайн")
  }

  return (
    <>
      <PageHeader
        title="Дизайны"
        subtitle="Оболочка клипа: фон, вебка, панель с хуком, пилюли, субтитры. У каждого клипа свой дизайн — по умолчанию его выбирает Studio: с вебкой или без. Свой дизайн можно задать источнику («Источники» → «Изменить») или поменять у клипа на модерации."
        actions={
          <Button onClick={() => openCopy(data?.find((d) => d.defaultFor === "no_webcam") || null)}>
            <Plus /> Новый дизайн
          </Button>
        }
      />

      {!data && <Skeleton className="h-96" />}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
        {data?.map((d) => (
          <div key={d.id} className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card">
            <Link href={`/designs/${d.id}`} className="relative block aspect-[9/16] overflow-hidden bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- превью рендерит бэк */}
              <img src={api.designPreviewUrl(d.id, d.updatedAt)} alt="" className="size-full object-cover transition-transform group-hover:scale-[1.02]" loading="lazy" />
            </Link>
            <div className="grid gap-2 p-3">
              <Link href={`/designs/${d.id}`} className="font-bold hover:text-primary">
                {d.name}
              </Link>
              <div className="flex flex-wrap gap-1">
                {d.builtin && (
                  <Hint content="Утверждённый шаблон HypeCuts. Его нельзя менять — сделай копию.">
                    <Pill tone="brand">утверждён</Pill>
                  </Hint>
                )}
                <Pill tone="muted">{d.needsWebcam ? "с вебкой" : "без вебки"}</Pill>
                <Pill tone="muted">{d.spec.layout === "full" ? "весь экран" : d.spec.layout === "stack" ? "стопка" : d.spec.layout === "float" ? "карточка" : "панель"}</Pill>
                {d.defaultFor && (
                  <Hint content={d.defaultFor === "webcam" ? "Так оформляются клипы, где у стримера есть вебка (если у источника не выбран свой дизайн)" : "Так оформляются клипы без вебки — VTuber, без камеры"}>
                    <Pill tone="ok">по умолч. {d.defaultFor === "webcam" ? "с вебкой" : "без вебки"}</Pill>
                  </Hint>
                )}
              </div>
              {d.usage && (d.usage.clips > 0 || d.usage.targets > 0) && (
                <div className="text-[11px] text-muted-foreground">
                  клипов: {d.usage.clips}
                  {d.usage.targets ? ` · источников: ${d.usage.targets}` : ""}
                </div>
              )}
              <div className="mt-1 flex gap-1">
                <Button size="xs" variant="outline" onClick={() => openCopy(d)}>
                  <Copy /> Копия
                </Button>
                {!d.builtin && (
                  <Button size="xs" variant="ghost" className="ml-auto text-red-300 hover:text-red-200" onClick={() => remove(d)}>
                    <Trash2 />
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={name !== ""} onOpenChange={(v) => !v && setName("")}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Новый дизайн</DialogTitle>
            <DialogDescription>Создаётся копией выбранного — дальше меняй настройками или напиши в чате, что поправить.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Название</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="grid gap-1.5">
              <Label>Основа</Label>
              <div className="grid grid-cols-2 gap-2">
                {data
                  ?.filter((d) => !d.builtin)
                  .map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setCopyFrom(d)}
                      className={cn("rounded-lg border p-2 text-left text-xs", copyFrom?.id === d.id ? "border-primary/60 bg-primary/10" : "border-border hover:border-primary/30")}
                    >
                      {d.name}
                    </button>
                  ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setName("")}>
              Отмена
            </Button>
            <Button onClick={create} disabled={busy || name.trim().length < 2}>
              {busy && <Loader2 className="animate-spin" />} Создать
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
