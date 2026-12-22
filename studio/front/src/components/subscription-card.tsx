"use client"

import { useState } from "react"
import { Gauge, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { api, type AgentStats, type RateWindow } from "@/lib/api"
import { fmtAgo, fmtDateTime, fmtIn, fmtTokens } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Лимиты подписки Claude: реальные проценты из rate_limit_event последнего запуска. */
export function SubscriptionCard({ stats, onProbe }: { stats?: AgentStats; onProbe: () => void }) {
  const [busy, setBusy] = useState(false)
  const sub = stats?.subscription

  const probe = async () => {
    setBusy(true)
    try {
      await api.usageProbe()
      toast("Замеряю лимиты — обновится через ~10 секунд")
      setTimeout(onProbe, 12000)
    } catch {
      toast.error("Бэк не отвечает")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Gauge className="size-4 text-primary" />
          <CardTitle>Подписка Claude</CardTitle>
          {sub && (
            <span className="text-xs text-muted-foreground" title={fmtDateTime(sub.capturedAt)}>
              замер {fmtAgo(sub.capturedAt)}
            </span>
          )}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={probe} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Обновить
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-[1fr_1fr_1.1fr]">
        {!stats ? (
          <Skeleton className="h-20 md:col-span-3" />
        ) : !sub ? (
          <p className="text-sm text-muted-foreground md:col-span-3">Замера ещё не было — нажми «Обновить».</p>
        ) : (
          <>
            <Window title="Окно 5 часов" window={sub.fiveHour} />
            <Window title="Неделя" window={sub.sevenDay} />
            <div className="grid content-start gap-1.5 text-sm">
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Studio съел</div>
              <Row label="за 5 ч" value={`${fmtTokens(stats.studio.fiveHours.inputTokens)} контекст · ${fmtTokens(stats.studio.fiveHours.outputTokens)} ответ`} hint={`${stats.studio.fiveHours.runs} запусков`} />
              <Row label="за 24 ч" value={`${fmtTokens(stats.studio.day.inputTokens)} · ${fmtTokens(stats.studio.day.outputTokens)}`} hint={`${stats.studio.day.runs} запусков`} />
              <Row label="за 7 дн" value={`${fmtTokens(stats.studio.week.inputTokens)} · ${fmtTokens(stats.studio.week.outputTokens)}`} hint={`${stats.studio.week.runs} запусков`} />
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">Проценты — общий лимит аккаунта: туда входят и твои сессии Claude Code, не только агенты.</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Window({ title, window: w }: { title: string; window: RateWindow | null }) {
  if (!w) return <div className="text-sm text-muted-foreground">{title}: нет данных</div>
  const pct = Math.round(w.utilization * 100)
  const tone = pct >= 85 ? "bg-red-400" : pct >= 60 ? "bg-amber-400" : "bg-primary"
  return (
    <div className="grid content-start gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</span>
        <span className="text-xs text-muted-foreground" title={w.resetsAt ? fmtDateTime(w.resetsAt) : ""}>
          сброс {fmtIn(w.resetsAt)}
        </span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-black italic tracking-tight">{pct}%</span>
        <span className="text-sm text-muted-foreground">использовано · осталось {100 - pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={title}>
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
      {pct >= 85 && <p className="text-xs text-red-300">⚠ Близко к лимиту — агенты могут начать падать до сброса.</p>}
    </div>
  )
}

function Row({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-14 text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-sm">{value}</span>
      <span className="ml-auto text-xs text-muted-foreground">{hint}</span>
    </div>
  )
}
