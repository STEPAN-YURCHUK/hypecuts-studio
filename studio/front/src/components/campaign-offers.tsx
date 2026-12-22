"use client"

import { useState } from "react"
import { Check, ChevronDown, ExternalLink, Loader2, RotateCw, Search, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Hint } from "@/components/hint"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type CampaignOffer } from "@/lib/api"
import { fmtAgo, type Tone } from "@/lib/format"
import { cn } from "@/lib/utils"

const STATUS: Record<CampaignOffer["status"], { label: string; tone: Tone }> = {
  NEW: { label: "оценивает", tone: "info" },
  PROPOSED: { label: "подходит", tone: "brand" },
  SKIPPED: { label: "не подходит", tone: "muted" },
  JOINING: { label: "подключаю…", tone: "info" },
  ACTIVE: { label: "подключена", tone: "ok" },
  FAILED: { label: "не вышло", tone: "danger" },
  REJECTED: { label: "отказ", tone: "muted" },
}

const KIND: Record<string, string> = {
  footage: "монтаж из футажа",
  streamer: "нарезка стримера",
  other: "другое",
}

const money = (cents?: number) => (cents == null ? "—" : `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: cents >= 100000 ? 0 : 2 })}`)

/**
 * Кампании, которые нашёл Scout на Content Rewards: подходящие — с кнопкой «Подключить»
 * (или Studio подключает сама в режиме «сам»), отсеянные — свёрнуты.
 */
export function CampaignOffers({ onConnected }: { onConnected: () => void }) {
  const { data, mutate } = useApi<{ mode: "auto" | "ask"; offers: CampaignOffer[] }>("/campaign-offers", { refreshInterval: 8000 })
  const [busy, setBusy] = useState<string | null>(null)
  const [showSkipped, setShowSkipped] = useState(false)

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      mutate()
      onConnected()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Бэк не отвечает")
    } finally {
      setBusy(null)
    }
  }

  const offers = data?.offers || []
  const main = offers.filter((o) => !["SKIPPED", "REJECTED"].includes(o.status))
  const skipped = offers.filter((o) => ["SKIPPED", "REJECTED"].includes(o.status))

  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full min-w-0 lg:w-auto lg:flex-1">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Search className="size-4 text-primary" /> Найденные кампании
          </h2>
          <p className="text-xs text-muted-foreground">
            Scout каждое утро (8:45) смотрит новые кампании Content Rewards, отсеивает неподходящие и настраивает подходящие. Монтаж из официального футажа Studio умеет подключать полностью: вступает в кампанию, качает футаж и заводит её здесь.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-border p-0.5 text-xs">
          {(["auto", "ask"] as const).map((m) => (
            <Hint key={m} content={m === "auto" ? "Подходящий монтаж из футажа Studio подключает сама и пишет в Telegram. Клипы всё равно проходят твою модерацию." : "Studio только предлагает — подключаешь кнопкой «Подключить»."}>
              <button
                type="button"
                onClick={() => act(`m${m}`, () => api.setCampaignScoutMode(m), m === "auto" ? "Подключаю подходящие сам" : "Только предлагаю")}
                className={cn("rounded-md px-2.5 py-1 font-semibold", data?.mode === m ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
              >
                {m === "auto" ? "Подключать сам" : "Только предлагать"}
              </button>
            </Hint>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => act("scan", api.scanCampaignOffers, "Scout ищет кампании — пара минут")} disabled={busy !== null}>
          {busy === "scan" ? <Loader2 className="animate-spin" /> : <Search />} Найти сейчас
        </Button>
      </div>

      {data && !main.length && (
        <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          Пока ничего нового. {skipped.length ? `Отсеяно: ${skipped.length}.` : "Нажми «Найти сейчас» или дождись утра."}
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-2">
        {main.map((o) => (
          <OfferCard key={o.id} offer={o} busy={busy} act={act} />
        ))}
      </div>

      {skipped.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowSkipped((v) => !v)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("size-3.5 transition-transform", showSkipped && "rotate-180")} /> Отсеянные ({skipped.length}) — почему не подошли
          </button>
          {showSkipped && (
            <div className="mt-2 grid gap-1.5">
              {skipped.map((o) => (
                <div key={o.id} className="flex flex-wrap items-start gap-2 rounded-lg bg-muted/30 px-3 py-2 text-xs">
                  <span className="font-semibold">{o.name}</span>
                  <span className="text-muted-foreground">{rates(o)}</span>
                  <span className="basis-full text-muted-foreground">{o.reason}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function rates(o: CampaignOffer) {
  return (o.data.payouts || [])
    .filter((p) => ["tiktok", "instagram", "youtube"].includes(p.platform))
    .map((p) => `${p.platform === "tiktok" ? "TT" : p.platform === "instagram" ? "IG" : "YT"} ${money(p.rateCents)}/1K`)
    .join(" · ")
}

function OfferCard({ offer: o, busy, act }: { offer: CampaignOffer; busy: string | null; act: (k: string, fn: () => Promise<unknown>, ok: string) => void }) {
  const left = o.data.budgetCents != null ? o.data.budgetCents * (1 - (o.data.spentPercent || 0) / 100) : null
  return (
    <div className={cn("rounded-xl border bg-card p-4", o.status === "PROPOSED" ? "border-primary/40" : o.status === "FAILED" ? "border-red-400/40" : "border-border")}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-bold">
            {o.name}
            <a href={`https://contentrewards.com/c/campaigns/${o.crCampaignId}`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" title="Открыть на Content Rewards">
              <ExternalLink className="size-3.5" />
            </a>
          </div>
          <div className="text-xs text-muted-foreground">
            {o.organization} · найдена {fmtAgo(o.createdAt)}
          </div>
        </div>
        <Pill tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Pill>
        {o.kind && <Pill tone="muted">{KIND[o.kind]}</Pill>}
        {o.data.joined && (
          <Hint content="Аккаунт уже вступил в эту кампанию раньше, но Studio по ней клипы не делала">
            <Pill tone="info">уже вступил</Pill>
          </Hint>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span className="font-semibold text-foreground">{rates(o) || "ставки —"}</span>
        {left != null && (
          <span className="text-muted-foreground">
            осталось {money(left)} из {money(o.data.budgetCents)} · {o.data.creators ?? "?"} клипперов
          </span>
        )}
        {o.score != null && (
          <Hint content="Оценка Scout: насколько подходит HypeCuts и насколько выгодно (ставка, бюджет, конкуренция)">
            <span className="text-muted-foreground">оценка {o.score}/100</span>
          </Hint>
        )}
      </div>

      {o.reason && <p className="mt-2 text-sm">{o.reason}</p>}
      {o.config && (
        <p className="mt-1 text-xs text-muted-foreground">
          Настройка: «{o.config.title}» · плашка {o.config.tagline} · {o.config.minSec}–{o.config.maxSec} с · {o.config.platforms.join(", ")} · правил для Editor: {o.config.rules.length}
        </p>
      )}
      {o.error && <p className="mt-2 rounded-md bg-red-500/10 p-2 text-xs text-red-200">{o.error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {o.status === "PROPOSED" && o.kind === "footage" && (
          <Button size="sm" onClick={() => act(`a${o.id}`, () => api.acceptCampaignOffer(o.id), "Подключаю: вступаю, качаю футаж, завожу кампанию")} disabled={busy !== null}>
            {busy === `a${o.id}` ? <Loader2 className="animate-spin" /> : <Check />} Подключить
          </Button>
        )}
        {o.status === "PROPOSED" && o.kind === "streamer" && (
          <span className="text-xs text-muted-foreground">Кампании «нарезка стримера» Studio пока не подключает сама — это следующий шаг.</span>
        )}
        {o.status === "FAILED" && (
          <Button size="sm" variant="outline" onClick={() => act(`a${o.id}`, () => api.acceptCampaignOffer(o.id), "Пробую снова")} disabled={busy !== null || !o.config}>
            <RotateCw /> Повторить
          </Button>
        )}
        {o.status === "JOINING" && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> вступаю в кампанию и качаю футаж…
          </span>
        )}
        {o.status === "ACTIVE" && <span className="text-xs text-emerald-300">Кампания заведена ниже — клипы пойдут через модерацию.</span>}
        {["PROPOSED", "FAILED"].includes(o.status) && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => act(`r${o.id}`, () => api.rejectCampaignOffer(o.id), "Отказались")} disabled={busy !== null}>
            <X /> Не нужно
          </Button>
        )}
      </div>
    </div>
  )
}
