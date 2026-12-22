"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronRight, Clapperboard, ExternalLink, Gamepad2, Loader2, Pause, Pencil, Play, Plus, Radar, Search, Sparkles, Trash2, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ChatChart } from "@/components/chat-chart"
import { Hint } from "@/components/hint"
import { PageHeader } from "@/components/page-header"
import { Pill } from "@/components/pill"
import { RunScoutDialog } from "@/components/run-scout-dialog"
import { ScoutTargetDialog } from "@/components/scout-target-dialog"
import { useApi } from "@/hooks/use-api"
import { cn } from "@/lib/utils"
import { useNow } from "@/hooks/use-now"
import { api, ApiError, type PickTrace, type ScoutPick, type ScoutRun, type ScoutRunTrace, type ScoutTarget, type VodSource } from "@/lib/api"
import { AgentRunBlock, PickOutcome, PickTimeline, humanPickError, pickNow } from "@/components/scout-trace"
import { fmtDateTime, fmtNum, type Tone } from "@/lib/format"

const RUN_STATUS: Record<ScoutRun["status"], { label: string; tone: Tone }> = {
  SCANNING: { label: "ищет", tone: "info" },
  DECIDING: { label: "выбирает", tone: "info" },
  FETCHING: { label: "скачивает", tone: "info" },
  DONE: { label: "готово", tone: "ok" },
  NOTHING_NEEDED: { label: "запас полный", tone: "muted" },
  FAILED: { label: "ошибка", tone: "danger" },
}

const SIGNAL: Record<string, string> = {
  chat: "чат взорвался",
  clip: "клип зрителей",
  link: "твоя ссылка",
  game_clip: "топ-клип игры",
  replay: "часто пересматривают",
  comments: "таймкоды в комментах",
}

/** Ошибки выбора — человеческим языком. */
function pickProblem(error: string) {
  if (/backup — not needed/.test(error)) return { text: "запасной — не понадобился", tone: "muted" as Tone }
  if (/no webcam/.test(error)) return { text: "нет вебки в кадре — пропущен", tone: "warn" as Tone }
  if (/vod|playlist|yt-dlp|download|ffmpeg/i.test(error)) return { text: "не скачалось", tone: "danger" as Tone }
  return { text: "ошибка", tone: "danger" as Tone }
}

function ago(iso: string | null, now: number) {
  if (!iso) return "ещё не было"
  const h = Math.round((now - new Date(iso).getTime()) / 3600_000)
  if (h < 1) return "только что"
  if (h < 24) return `${h} ч назад`
  return `${Math.round(h / 24)} дн назад`
}

export default function SourcesPage() {
  const targets = useApi<ScoutTarget[]>("/scout/targets", { refreshInterval: 15000 })
  const runs = useApi<ScoutRun[]>("/scout/runs", { refreshInterval: 8000 })
  const [dialog, setDialog] = useState<{ target: ScoutTarget | null; kind: ScoutTarget["kind"] } | null>(null)

  const streamers = (targets.data || []).filter((t) => t.kind === "STREAMER")
  const games = (targets.data || []).filter((t) => t.kind === "GAME")
  const titleById = new Map((targets.data || []).map((t) => [t.id, t.title]))

  return (
    <>
      <PageHeader
        title="Источники"
        subtitle="Откуда берутся клипы: за кем и чем следит Scout. Он сам ищет моменты 2 раза в день (10:00 и 18:00), Editor монтирует их по шаблону HypeCuts, а готовые клипы приходят тебе на «Клипы»."
        actions={
          <>
            <RunScoutDialog onStarted={() => runs.mutate()} />
            <Button onClick={() => setDialog({ target: null, kind: "STREAMER" })}>
              <Plus /> Добавить источник
            </Button>
          </>
        }
      />

      <HowItWorks />

      <Section
        icon={UserRound}
        title="Стримеры"
        hint="Свежие стримы канала на Twitch или YouTube: Scout смотрит, где чат взорвался, какие клипы нарезали зрители и что чаще пересматривают."
        onAdd={() => setDialog({ target: null, kind: "STREAMER" })}
        addLabel="Стример"
      >
        {!targets.data && <Skeleton className="h-40" />}
        {targets.data && !streamers.length && <Empty text="Стримеров нет. Добавь канал Twitch или YouTube — Scout будет нарезать его свежие стримы." />}
        {streamers.map((t) => (
          <TargetCard key={t.id} target={t} onEdit={() => setDialog({ target: t, kind: t.kind })} onChanged={() => targets.mutate()} onRun={() => runs.mutate()} />
        ))}
      </Section>

      <Section
        icon={Gamepad2}
        title="Игры"
        hint="Самые популярные клипы Twitch по игре — от любых стримеров. Например, GTA VI после выхода."
        onAdd={() => setDialog({ target: null, kind: "GAME" })}
        addLabel="Игра"
      >
        {targets.data && !games.length && (
          <Empty text="Игр нет. Добавь игру (например, GTA VI) — Scout будет брать самые просматриваемые клипы по ней от любых стримеров." />
        )}
        {games.map((t) => (
          <TargetCard key={t.id} target={t} onEdit={() => setDialog({ target: t, kind: t.kind })} onChanged={() => targets.mutate()} onRun={() => runs.mutate()} />
        ))}
      </Section>

      <RecentRuns runs={runs.data} titleById={titleById} />

      <FreshStreams runs={runs.data} />

      {dialog && (
        <ScoutTargetDialog
          key={dialog.target?.id ?? `new-${dialog.kind}`}
          target={dialog.target}
          initialKind={dialog.kind}
          open
          onOpenChange={(v) => !v && setDialog(null)}
          onSaved={() => targets.mutate()}
        />
      )}
    </>
  )
}

function HowItWorks() {
  const steps = [
    { icon: Search, title: "1. Scout ищет", text: "У стримеров — пики чата и клипы зрителей в свежих стримах. У игр — самые просматриваемые клипы Twitch." },
    { icon: Sparkles, title: "2. Editor монтирует", text: "Выбирает лучший кусок, пишет хук и подпись, рендерит в шаблоне HypeCuts. Нужна вебка стримера в кадре." },
    { icon: Clapperboard, title: "3. Ты одобряешь", text: "Готовый клип приходит на «Клипы» и в Telegram: ✅ — в расписание, ❌ — переделать." },
  ]
  return (
    <div className="mb-8 grid gap-3 md:grid-cols-3">
      {steps.map(({ icon: Icon, title, text }) => (
        <div key={title} className="flex gap-3 rounded-xl border border-border bg-card/60 p-3.5">
          <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <div className="text-sm font-semibold">{title}</div>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{text}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function Section({
  icon: Icon,
  title,
  hint,
  onAdd,
  addLabel,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  hint: string
  onAdd: () => void
  addLabel: string
  children: React.ReactNode
}) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Icon className="size-4 text-primary" /> {title}
          </h2>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onAdd}>
          <Plus /> {addLabel}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{children}</div>
    </section>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground md:col-span-2 2xl:col-span-3">{text}</div>
}

function TargetCard({ target: t, onEdit, onChanged, onRun }: { target: ScoutTarget; onEdit: () => void; onChanged: () => void; onRun: () => void }) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const isGame = t.kind === "GAME"
  const youtube = t.platform === "YOUTUBE"
  const link = isGame
    ? `https://www.twitch.tv/directory/category/${encodeURIComponent(t.twitchGame || "")}`
    : youtube
      ? `https://www.youtube.com/@${t.youtubeHandle}/streams`
      : `https://www.twitch.tv/${t.twitchLogin}`

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      onChanged()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Бэк не отвечает")
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }

  return (
    <Card className={t.active ? "" : "opacity-60"}>
      <CardContent className="grid gap-3">
        <div className="flex items-start gap-3">
          {t.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- маленькие картинки Twitch
            <img src={t.imageUrl} alt="" className={isGame ? "h-16 w-12 rounded-md object-cover" : "size-12 rounded-full object-cover"} />
          ) : (
            <div className={isGame ? "h-16 w-12 rounded-md bg-muted" : "size-12 rounded-full bg-muted"} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-bold">{t.title}</span>
              <a href={link} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" title={youtube ? "Открыть на YouTube" : "Открыть на Twitch"}>
                <ExternalLink className="size-3.5" />
              </a>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              <Pill tone={t.active ? "ok" : "muted"}>{t.active ? "следит" : "на паузе"}</Pill>
              {!isGame && <Pill tone={youtube ? "danger" : "info"}>{youtube ? "YouTube" : "Twitch"}</Pill>}
              {!isGame && !youtube && t.youtubeHandle && (
                <Hint content={`Scout ищет моменты и на YouTube: youtube.com/@${t.youtubeHandle}`}>
                  <a href={`https://www.youtube.com/@${t.youtubeHandle}/streams`} target="_blank" rel="noreferrer" className="inline-flex align-middle">
                    <Pill tone="danger">+ YouTube</Pill>
                  </a>
                </Hint>
              )}
              {isGame ? (
                <>
                  <Hint content="Надпись игры на панели клипа">
                    <Pill tone="brand">{t.label}</Pill>
                  </Hint>
                  <Hint content="Scout берёт клипы Twitch не меньше стольких просмотров">
                    <Pill tone="muted">от {fmtNum(t.minViews)} просм.</Pill>
                  </Hint>
                </>
              ) : (
                <Hint content={t.gameFilter.length ? `Только стримы: ${t.gameFilter.join(", ")}` : "Стримы по любым играм"}>
                  <Pill tone="muted">{t.gameFilter.length ? `только ${t.gameFilter.slice(0, 2).join(", ")}${t.gameFilter.length > 2 ? "…" : ""}` : "любые игры"}</Pill>
                </Hint>
              )}
              {t.languages.includes("EN") && <Pill tone="muted">EN</Pill>}
              <Hint content={t.cam ? "Положение вебки задано вручную — точно как в утверждённых клипах" : "Вебку Studio находит сама по лицу в каждом окне; без вебки момент пропускается"}>
                <Pill tone="muted">{t.cam ? "вебка задана" : "вебка: авто"}</Pill>
              </Hint>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center">
          <Stat label="клипов" value={t.stats.clips} hint="Сколько клипов Studio уже сделала из этого источника" />
          <Stat label="модерация" value={t.stats.inReview} hint="Ждут твоего ✅ / ❌ на «Клипах»" highlight={t.stats.inReview > 0} />
          <Stat label="вышло" value={t.stats.posted} hint="Опубликовано" />
          <Stat label="просмотры" value={fmtNum(t.stats.views)} hint="Сумма просмотров всех вышедших постов" />
        </div>
        <div className="text-xs text-muted-foreground">
          Последний клип: {ago(t.stats.lastClipAt, now)}
          {t.notes ? ` · ${t.notes}` : ""}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <RunScoutDialog
            only={t.id}
            onStarted={onRun}
            trigger={(open) => (
              <Button size="sm" onClick={open} disabled={!t.active || busy}>
                <Radar /> Искать сейчас
              </Button>
            )}
          />
          <Button size="sm" variant="outline" onClick={onEdit} disabled={busy}>
            <Pencil /> Изменить
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => act(() => api.updateScoutTarget(t.id, { active: !t.active }), t.active ? "На паузе — Scout сюда не смотрит" : "Scout снова следит")}
            disabled={busy}
          >
            {busy ? <Loader2 className="animate-spin" /> : t.active ? <Pause /> : <Play />} {t.active ? "Пауза" : "Включить"}
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto text-red-300 hover:text-red-200" onClick={() => setConfirm(true)} disabled={busy}>
            <Trash2 />
          </Button>
        </div>
      </CardContent>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Удалить «{t.title}» из источников?</DialogTitle>
            <DialogDescription>Scout перестанет сюда смотреть. Уже сделанные клипы и их статистика останутся. Если нужно временно — лучше «Пауза».</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button variant="destructive" onClick={() => act(() => api.deleteScoutTarget(t.id), "Источник удалён")} disabled={busy}>
              <Trash2 /> Удалить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Stat({ label, value, hint, highlight }: { label: string; value: number | string; hint: string; highlight?: boolean }) {
  return (
    <Hint content={hint} className="block">
      <div className={`w-full rounded-lg px-1 py-1.5 ${highlight ? "bg-primary/15 ring-1 ring-primary/40" : "bg-muted/40"}`}>
        <div className="-skew-x-12 font-display text-base font-black leading-none">{value}</div>
        <div className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      </div>
    </Hint>
  )
}

function RecentRuns({ runs, titleById }: { runs?: ScoutRun[]; titleById: Map<number, string> }) {
  return (
    <section className="mb-8">
      <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
        <Radar className="size-4 text-primary" /> Последние поиски
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">Что Scout нашёл и что из этого взял. Нажми на поиск, чтобы увидеть, почему выбрал именно эти моменты.</p>
      <div className="grid gap-2">
        {!runs && <Skeleton className="h-24" />}
        {runs?.length === 0 && <Empty text="Scout ещё не запускался." />}
        {runs?.slice(0, 8).map((run) => {
          const taken = run.picks.filter((p) => p.clipId)
          const where = run.params?.targetIds?.length
            ? run.params.targetIds.map((id) => titleById.get(id) || `#${id}`).join(", ")
            : run.params?.streamers?.length
              ? run.params.streamers.join(", ")
              : "все источники"
          return (
            <RunItem key={run.id} run={run}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
                <span className="font-mono text-xs text-muted-foreground">{fmtDateTime(run.createdAt)}</span>
                <Pill tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</Pill>
                <span className="text-muted-foreground">{run.trigger === "cron" ? "по расписанию" : "вручную"} · {where}</span>
                <span className="ml-auto">
                  {run.status === "NOTHING_NEEDED" ? (
                    <span className="text-xs text-muted-foreground">клипов в запасе хватает — не искал</span>
                  ) : (
                    <>
                      нашёл <b>{run.moments.length}</b> → взял <b className="text-primary">{taken.length}</b>
                      {taken.length > 0 && (
                        <span className="text-xs text-muted-foreground"> ({taken.map((p) => `#${p.clipId}`).join(", ")})</span>
                      )}
                    </>
                  )}
                </span>
              </summary>
            </RunItem>
          )
        })}
      </div>
    </section>
  )
}

/** Раскрытый поиск: лента грузится только когда открыт; пока что-то в работе — обновляется каждые 3 с. */
function RunItem({ run, children }: { run: ScoutRun; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const trace = useApi<ScoutRunTrace>(open ? `/scout/runs/${run.id}/trace` : null, {
    refreshInterval: (t) => (!t || ["SCANNING", "DECIDING", "FETCHING"].includes(run.status) || t.picks.some((p) => pickNow(p)?.live) ? 3000 : 0),
  })
  return (
    <details className="group rounded-xl border border-border bg-card/60 px-4 py-3" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      {children}
      <div className="mt-3 grid gap-2 border-t border-border pt-3">
        {run.params?.idea && <p className="text-xs text-muted-foreground">Твоя подсказка: «{run.params.idea}»</p>}
        {trace.data?.agentRuns.length ? (
          <ol className="grid gap-1 text-xs">
            {trace.data.agentRuns.map((r) => (
              <AgentRunBlock key={r.id} run={r} momentLabel={(id) => momentLabel(run, id)} />
            ))}
          </ol>
        ) : null}
        {!run.picks.length && <p className="text-xs text-muted-foreground">{run.error ? humanRunError(run.error) : "Ничего не выбрано."}</p>}
        {run.picks.map((pick) => (
          <PickRow key={pick.momentId} pick={pick} run={run} trace={trace.data?.picks.find((p) => p.momentId === pick.momentId)} />
        ))}
      </div>
    </details>
  )
}

/** Момент коротко: «Swagg · чат 35:06» / «JoeWo · клип зрителей». */
function momentLabel(run: ScoutRun, id: string) {
  const m = run.moments.find((x) => x.id === id)
  if (!m) return id
  const at = `${Math.floor(m.at / 3600) ? `${Math.floor(m.at / 3600)}:` : ""}${String(Math.floor((m.at % 3600) / 60)).padStart(2, "0")}:${String(Math.floor(m.at % 60)).padStart(2, "0")}`
  return `${m.streamer} · ${(SIGNAL[m.signal] || m.signal).toLowerCase()}${m.vodId?.startsWith("yt-") ? " (YouTube)" : ""} · ${at}`
}

function humanRunError(error: string) {
  if (/no fresh moments/.test(error)) return "Свежих моментов не нашлось (нет новых стримов или клипов)."
  if (/^sources failed:/.test(error))
    return `Не смог опросить источники (сбой Twitch/YouTube, не «пусто») — запусти ещё раз через пару минут. ${error.replace(/^sources failed:\s*/, "")}`
  if (/agent picked nothing/.test(error)) return `Scout посмотрел и не взял ничего: ${error.replace(/^agent picked nothing:\s*/, "")}`
  return error
}

function PickRow({ pick, run, trace }: { pick: ScoutPick; run: ScoutRun; trace?: PickTrace }) {
  const m = run.moments.find((x) => x.id === pick.momentId)
  const problem = pick.error ? pickProblem(pick.error) : null
  const now = pickNow(trace)
  const [expanded, setExpanded] = useState(false)
  const canExpand = Boolean(trace && (trace.stage || trace.clip || trace.agentRuns.length))
  return (
    <div className="rounded-lg bg-muted/40 p-2.5 text-xs">
      <div
        className={cn("mb-1 flex flex-wrap items-center gap-1.5", canExpand && "cursor-pointer")}
        onClick={(e) => {
          if (canExpand && !(e.target as HTMLElement).closest("a")) setExpanded((v) => !v)
        }}
      >
        {canExpand && <ChevronRight className={cn("size-3 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />}
        <Pill tone="info">{SIGNAL[m?.signal || ""] || m?.signal}</Pill>
        <span className="font-semibold">{m?.streamer}</span>
        <span className="text-muted-foreground">{pick.game}</span>
        {m?.vodId?.startsWith("yt-") && (
          <a href={`https://www.youtube.com/watch?v=${m.vodId.slice(3)}&t=${Math.round(m.at)}s`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">
            <ExternalLink className="inline size-3" />
          </a>
        )}
        {m?.clipSlug && (
          <a href={`https://clips.twitch.tv/${m.clipSlug}`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">
            <ExternalLink className="inline size-3" />
          </a>
        )}
        <span className="ml-auto">
          {now ? (
            <span className="inline-flex items-center gap-1.5">
              {now.live && <Loader2 className="size-3 animate-spin text-sky-300" />}
              <Pill tone={now.tone}>{now.text}</Pill>
              {pick.clipId && (
                <Link href="/clips" className="font-semibold text-primary hover:underline">
                  #{pick.clipId} →
                </Link>
              )}
            </span>
          ) : pick.clipId ? (
            <Link href="/clips" className="font-semibold text-primary hover:underline">
              клип #{pick.clipId} →
            </Link>
          ) : problem ? (
            <Hint content={pick.error}>
              <Pill tone={problem.tone}>{problem.text}</Pill>
            </Hint>
          ) : (
            <span className="text-muted-foreground">в работе…</span>
          )}
        </span>
      </div>
      <p className="text-muted-foreground">
        <b className="mr-1 font-semibold text-foreground/80">Scout:</b>
        {pick.reason}
      </p>
      <PickOutcome trace={trace} backup={pick.error === "backup — not needed"} />
      {!trace && pick.error && pick.error !== "backup — not needed" && (
        <p className="mt-1.5 rounded-md bg-red-500/10 px-2 py-1.5 text-red-100">
          <b className="mr-1">Не получилось:</b>
          {humanPickError(pick.error)}
        </p>
      )}
      {expanded && trace && <PickTimeline trace={trace} />}
      {canExpand && !expanded && <p className="mt-1 text-[11px] text-muted-foreground/70">нажми — пошагово, что с ним делали агенты</p>}
    </div>
  )
}

/** Свежие стримы с графиком чата — для любопытных, свёрнуто. */
function FreshStreams({ runs }: { runs?: ScoutRun[] }) {
  const [open, setOpen] = useState(false)
  const vods = useApi<VodSource[]>(open ? "/scout/vods" : null, { refreshInterval: 30000 })
  const windowsByVod = new Map<string, { start: number; length: number; label: string }[]>()
  for (const run of runs || []) {
    for (const pick of run.picks) {
      const m = run.moments.find((x) => x.id === pick.momentId)
      if (!m || !pick.clipId) continue
      windowsByVod.set(m.vodId, [...(windowsByVod.get(m.vodId) || []), { start: m.windowStart, length: m.windowLength, label: `#${pick.clipId}` }])
    }
  }
  return (
    <details className="rounded-xl border border-border bg-card/40 px-4 py-3" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer list-none text-sm font-semibold">
        Свежие стримы и активность чата <span className="font-normal text-muted-foreground">— откуда Scout брал моменты (для любопытных)</span>
      </summary>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        {open && !vods.data && <Skeleton className="h-40" />}
        {vods.data?.map((vod) => (
          <div key={vod.id} className="rounded-lg border border-border/60 p-3">
            <div className="mb-1 flex items-center gap-2 text-sm">
              <span className="font-bold">{vod.streamer}</span>
              <span className="text-xs text-muted-foreground">
                {fmtDateTime(vod.recordedAt)} · {Math.round(vod.durationSec / 60)} мин · {vod.meta.game}
              </span>
              <a href={vod.url} target="_blank" rel="noreferrer" className="ml-auto text-muted-foreground hover:text-foreground" title="Открыть стрим">
                <ExternalLink className="size-3.5" />
              </a>
            </div>
            <div className="mb-2 truncate text-xs text-muted-foreground">{vod.title}</div>
            <ChatChart chat={vod.meta.chat || []} windows={windowsByVod.get(vod.externalId) || []} />
          </div>
        ))}
      </div>
    </details>
  )
}
