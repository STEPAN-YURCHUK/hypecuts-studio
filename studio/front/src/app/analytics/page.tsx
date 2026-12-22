"use client"

import { useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/page-header"
import { ViewsChart } from "@/components/views-chart"
import { cn } from "@/lib/utils"
import { useApi } from "@/hooks/use-api"
import { api, type AnalyticsOverview, type AnalyticsRow } from "@/lib/api"
import { PLATFORM, PLATFORM_COLOR, fmtAgo, fmtDateTime, fmtMoney, fmtNum } from "@/lib/format"

export default function AnalyticsPage() {
  const overview = useApi<AnalyticsOverview>("/analytics/overview?days=30", { refreshInterval: 60000 })
  const rows = useApi<AnalyticsRow[]>("/analytics/posts?days=30", { refreshInterval: 60000 })
  const [busy, setBusy] = useState(false)

  const collect = async () => {
    setBusy(true)
    try {
      await api.collectStats()
      toast.success("Сбор статистики запущен — обновится через минуту-две")
    } catch {
      toast.error("Бэк не отвечает")
    } finally {
      setBusy(false)
    }
  }

  const t = overview.data?.totals
  return (
    <>
      <PageHeader
        title="Аналитика"
        subtitle={
          <>
            Последние 30 дней. TikTok и YouTube — публичные данные (yt-dlp), Instagram-просмотры и заработок — из Content Rewards (только кампании).
            {t?.lastCapturedAt && ` Снимок ${fmtAgo(t.lastCapturedAt)}.`}
          </>
        }
        actions={
          <Button variant="outline" onClick={collect} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Собрать сейчас
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Tile label="Просмотры" value={t ? fmtNum(t.views) : undefined} hint={t ? `${t.clips} клипов · ${t.posts} постов` : ""} />
        {overview.data?.byPlatform.map((p) => (
          <Tile
            key={p.platform}
            label={PLATFORM[p.platform].label}
            color={PLATFORM_COLOR[p.platform]}
            value={fmtNum(p.views)}
            hint={p.measured < p.posts ? `${p.measured}/${p.posts} постов с просмотрами` : `в среднем ${fmtNum(p.avgViews)} на пост`}
          />
        ))}
        <Tile label="Заработок" value={t ? fmtMoney(t.earningsCents) : undefined} hint="Content Rewards (оценка по CPM до выплаты)" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Просмотры по дню публикации</CardTitle>
          </CardHeader>
          <CardContent>{overview.data ? <ViewsChart data={overview.data.daily} /> : <Skeleton className="h-64" />}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Стримеры и кампании</CardTitle>
          </CardHeader>
          <CardContent>
            {!overview.data ? (
              <Skeleton className="h-48" />
            ) : (
              <>
              {/* Телефон: строка на источник */}
              <div className="grid gap-1.5 sm:hidden">
                {[...overview.data.bySource].sort((a, b) => b.views - a.views).map((s) => (
                  <div key={s.key} className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{s.key}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {s.kind === "campaign" ? "кампания" : "стример"} · {s.clips} клип(ов) · ср. {fmtNum(s.avgViews)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-semibold">{fmtNum(s.views)}</div>
                      <div className="text-[10px] text-muted-foreground">{s.kind === "campaign" ? fmtMoney(s.earningsCents) : "просм."}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Источник</TableHead>
                    <TableHead className="text-right">Клипы</TableHead>
                    <TableHead className="text-right">Просм.</TableHead>
                    <TableHead className="text-right">Сред.</TableHead>
                    <TableHead className="text-right">$</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...overview.data.bySource].sort((a, b) => b.views - a.views).map((s) => (
                    <TableRow key={s.key}>
                      <TableCell>
                        <div className="font-semibold">{s.key}</div>
                        <div className="text-[11px] text-muted-foreground">{s.kind === "campaign" ? "кампания" : "стример"}</div>
                      </TableCell>
                      <TableCell className="text-right font-mono">{s.clips}</TableCell>
                      <TableCell className="text-right font-mono">{fmtNum(s.views)}</TableCell>
                      <TableCell className="text-right font-mono">{fmtNum(s.avgViews)}</TableCell>
                      <TableCell className="text-right font-mono">{s.kind === "campaign" ? fmtMoney(s.earningsCents) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Посты</CardTitle>
        </CardHeader>
        <CardContent>
          {!rows.data ? (
            <Skeleton className="h-64" />
          ) : (
            <>
            {/* Телефон: карточка на клип, внутри — площадки */}
            <div className="grid gap-3 lg:hidden">
              {groupByClip(rows.data).map((g) => (
                <div key={g.clipId} className="rounded-xl border border-border bg-background/40 p-3">
                  <div className="font-semibold italic leading-snug">{g.hook1 || `Клип #${g.clipId}`}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    #{g.clipId} · {g.campaignKey || g.streamer || "—"} · {fmtDateTime(g.postedAt)}
                    {g.imported && " · до Studio"}
                  </div>
                  <div className="mt-2.5 grid gap-1">
                    {g.posts.map((r) => {
                      const dead = r.views === 0 && r.platform === "TIKTOK"
                      return (
                        <a
                          key={r.postId}
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className={cn("grid grid-cols-[1fr_auto_auto] items-center gap-3 rounded-lg px-2.5 py-2 text-sm", dead ? "bg-red-500/10 ring-1 ring-red-400/30" : "bg-muted/40")}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="size-2 rounded-sm" style={{ background: PLATFORM_COLOR[r.platform] }} />
                            {PLATFORM[r.platform].label}
                          </span>
                          <span className="text-right">
                            <span className={cn("font-mono font-semibold", dead && "text-red-300")}>{r.views == null ? "?" : fmtNum(r.views)}</span>
                            <span className="block text-[10px] text-muted-foreground">просм.{r.views24h ? ` · +${fmtNum(r.views24h)} за 24 ч` : ""}</span>
                          </span>
                          <span className="w-12 text-right">
                            <span className="font-mono">{fmtNum(r.likes)}</span>
                            <span className="block text-[10px] text-muted-foreground">лайки</span>
                          </span>
                        </a>
                      )
                    })}
                  </div>
                  {g.earningsCents > 0 && <div className="mt-2 text-right text-xs text-muted-foreground">заработок ≈ {fmtMoney(g.earningsCents)}</div>}
                </div>
              ))}
            </div>
            <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Клип</TableHead>
                  <TableHead className="w-28">Площадка</TableHead>
                  <TableHead className="w-28">Вышел</TableHead>
                  <TableHead className="w-24 text-right">Просм.</TableHead>
                  <TableHead className="w-24 text-right">за 24 ч</TableHead>
                  <TableHead className="w-20 text-right">Лайки</TableHead>
                  <TableHead className="w-20 text-right">$</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.data.map((r) => (
                  <TableRow key={r.postId}>
                    <TableCell className="max-w-0">
                      <a href={r.url} target="_blank" rel="noreferrer" className="block truncate font-semibold italic hover:text-primary">
                        {r.hook1 || `#${r.clipId}`}
                      </a>
                      <span className="text-xs text-muted-foreground">
                        #{r.clipId} · {r.campaignKey || r.streamer || "—"}
                        {r.imported && " · до Studio"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5 text-sm">
                        <span className="size-2 rounded-sm" style={{ background: PLATFORM_COLOR[r.platform] }} />
                        {PLATFORM[r.platform].label}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fmtDateTime(r.postedAt)}</TableCell>
                    <TableCell className="text-right font-mono" title={r.views == null ? "Instagram не отдаёт просмотры без входа" : ""}>
                      {r.views == null ? "?" : fmtNum(r.views)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">{fmtNum(r.views24h)}</TableCell>
                    <TableCell className="text-right font-mono">{fmtNum(r.likes)}</TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      {r.earningsCents ? `${fmtMoney(r.earningsCents)}${r.earningsEstimated ? "*" : ""}` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
            </>
          )}
        </CardContent>
      </Card>
    </>
  )
}

/** Посты одного клипа вместе (порядок — как пришли: новые сверху), площадки TT → IG → YT. */
function groupByClip(rows: AnalyticsRow[]) {
  const order = { TIKTOK: 0, INSTAGRAM: 1, YOUTUBE: 2 }
  const map = new Map<number, AnalyticsRow & { posts: AnalyticsRow[] }>()
  for (const r of rows) {
    if (!map.has(r.clipId)) map.set(r.clipId, { ...r, earningsCents: 0, posts: [] })
    const g = map.get(r.clipId)!
    g.posts.push(r)
    g.earningsCents += r.earningsCents || 0
  }
  for (const g of map.values()) g.posts.sort((a, b) => order[a.platform] - order[b.platform])
  return [...map.values()]
}

function Tile({ label, value, hint, color }: { label: string; value?: string; hint: string; color?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {color && <span className="size-2 rounded-sm" style={{ background: color }} />}
          {label}
        </div>
        {value === undefined ? <Skeleton className="h-9 w-24" /> : <div className="text-3xl font-black italic tracking-tight">{value}</div>}
        <div className="text-xs text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  )
}
