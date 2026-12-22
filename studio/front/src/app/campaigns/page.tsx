"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2, Pause, Pencil, Play, Plus, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { CampaignForm } from "@/components/campaign-form"
import { CampaignOffers } from "@/components/campaign-offers"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { Hint } from "@/components/hint"
import { HINT } from "@/lib/hints"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Campaign } from "@/lib/api"
import { PLATFORM, fmtMoney, fmtNum } from "@/lib/format"

export default function CampaignsPage() {
  const { data, mutate } = useApi<Campaign[]>("/campaigns", { refreshInterval: 15000 })
  const [editing, setEditing] = useState<Campaign | null | "new">(null)
  const [deleting, setDeleting] = useState<Campaign | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      mutate()
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : ""
      toast.error(
        msg.startsWith("campaign_has_clips")
          ? `У кампании уже ${msg.split(":")[1]} клипов — удалить нельзя (история и сабмиты). Поставь её на паузу.`
          : msg === "campaign_paused"
            ? "Кампания на паузе — сначала включи её"
            : msg || "Бэк не отвечает",
      )
    } finally {
      setBusy(null)
      setDeleting(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Кампании"
        subtitle="Платные кампании Content Rewards. Для каждой Editor сам собирает монтаж-клипы из официального футажа, Studio публикует их днём в TikTok/Instagram и сабмитит в Content Rewards."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> Добавить кампанию
          </Button>
        }
      />

      <CampaignOffers onConnected={() => mutate()} />

      <h2 className="mb-3 text-base font-bold">Подключённые кампании</h2>
      {!data && <Skeleton className="h-64" />}
      {data?.length === 0 && (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">Кампаний пока нет — добавь первую.</div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {data?.map((c) => (
          <Card key={c.id} className={c.active ? "" : "opacity-60"}>
            <CardHeader>
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <CardTitle className="text-base">{c.title}</CardTitle>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{c.key}</div>
                </div>
                <Pill tone={c.active ? "ok" : "muted"}>{c.active ? "активна" : "на паузе"}</Pill>
                <Hint content={c.layout === "split" ? HINT.LAYOUT_SPLIT : HINT.LAYOUT_SINGLE}>
                  <Pill tone="muted">{c.layout === "split" ? "сплит" : "монтаж"}</Pill>
                </Hint>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex flex-wrap gap-2">
                {c.platforms.map((p) => (
                  <span key={p} className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset ${PLATFORM[p].className}`}>
                    {PLATFORM[p].label}
                    {c.rates[p]?.cpmCents ? ` · ${fmtMoney(c.rates[p]!.cpmCents)}/1K` : ""}
                    {c.rates[p]?.minPayoutCents ? ` · мин ${fmtMoney(c.rates[p]!.minPayoutCents)}` : ""}
                  </span>
                ))}
                {!c.crCampaignId && (
                  <Hint content={HINT.NO_CR_LINK}>
                    <Pill tone="danger">нет ссылки CR — сабмит не пойдёт</Pill>
                  </Hint>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                <Stat label="в работе" value={c.stats.inWork} />
                <Stat label="модерация" value={c.stats.inReview} highlight={c.stats.inReview > 0} />
                <Stat label="в расписании" value={c.stats.scheduled} />
                <Stat label="вышло" value={c.stats.posted} />
                <Stat label="просмотры" value={fmtNum(c.stats.views)} />
                <Stat label="заработок" value={fmtMoney(c.stats.earningsCents)} />
              </div>

              <div className="grid gap-1 text-xs text-muted-foreground">
                <div>
                  Футаж: <span className="text-foreground">{c.sources.dir ? `папка ${c.sources.dir.replace(/^исходники\//, "")}` : `${c.sources.files?.length || 0} файл(ов)`}</span> · клип {c.minSec}–{c.maxSec} с · держать {c.stock}
                </div>
                {c.tagline && <div>Плашка: <span className="text-foreground">{c.tagline}</span>{c.cta?.[0] ? ` · CTA: ${c.cta.join(" ")}` : ""}</div>}
                {c.notes && <div className="text-amber-200/80">{c.notes}</div>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => act(`p${c.id}`, () => api.produceCampaignClip(c.key), `Editor собирает клип «${c.title}» — появится на модерации через пару минут`)}
                  disabled={!c.active || busy !== null}
                >
                  {busy === `p${c.id}` ? <Loader2 className="animate-spin" /> : <Sparkles />} Сделать клип
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(c)}>
                  <Pencil /> Изменить
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => act(`a${c.id}`, () => api.updateCampaign(c.id, { active: !c.active }), c.active ? "Кампания на паузе — новых клипов не будет" : "Кампания включена")}
                  disabled={busy !== null}
                >
                  {c.active ? <Pause /> : <Play />} {c.active ? "Пауза" : "Включить"}
                </Button>
                <Button size="sm" variant="ghost" className="ml-auto text-red-300 hover:text-red-200" onClick={() => setDeleting(c)} disabled={busy !== null}>
                  <Trash2 /> Удалить
                </Button>
              </div>
              {c.stats.inReview > 0 && (
                <Link href="/clips" className="text-xs text-primary hover:underline">
                  {c.stats.inReview} клип(а) этой кампании ждут модерации →
                </Link>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {editing && (
        <CampaignForm key={editing === "new" ? "new" : editing.id} campaign={editing === "new" ? null : editing} open onOpenChange={(v) => !v && setEditing(null)} onSaved={() => mutate()} />
      )}

      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Удалить кампанию «{deleting?.title}»?</DialogTitle>
            <DialogDescription>Удалить можно только кампанию без клипов. Если клипы уже есть — поставь её на паузу: новых клипов не будет, а вышедшие продолжат считаться и сабмититься.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Отмена
            </Button>
            <Button variant="destructive" onClick={() => deleting && act(`d${deleting.id}`, () => api.deleteCampaign(deleting.id), "Кампания удалена")} disabled={busy !== null}>
              <Trash2 /> Удалить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Stat({ label, value, highlight }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <Hint content={HINT.CAMPAIGN_STAT[label]} className="block">
      <div className={`w-full rounded-lg px-2 py-2 text-center ${highlight ? "bg-primary/15 ring-1 ring-primary/40" : "bg-muted/40"}`}>
        <div className="-skew-x-12 font-display text-lg font-black leading-none">{value}</div>
        <div className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      </div>
    </Hint>
  )
}
