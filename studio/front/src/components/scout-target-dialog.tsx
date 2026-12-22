"use client"

import { useEffect, useState } from "react"
import { Gamepad2, Loader2, Search, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Design, type ScoutTarget, type TwitchGame } from "@/lib/api"
import { fmtNum } from "@/lib/format"
import { cn } from "@/lib/utils"

const ERRORS: Record<string, string> = {
  twitch_user_not_found: "Такого канала на Twitch нет",
  twitch_game_not_found: "Такой игры (категории) на Twitch нет — выбери из подсказок",
  twitch_login_invalid: "Не похоже на ссылку или ник Twitch",
  scout_target_exists: "Этот источник уже добавлен",
  youtube_handle_invalid: "Не похоже на ссылку на YouTube-канал — нужна вида youtube.com/@ник",
  youtube_channel_not_found: "Такого YouTube-канала нет",
}

const human = (e: unknown) => {
  const msg = e instanceof ApiError ? e.message : ""
  return ERRORS[msg.split(":")[0]] || msg || "Бэк не отвечает"
}

/**
 * Добавить источник (стример или игра) или поправить существующий.
 * Игра ищется по категориям Twitch — с обложкой и числом зрителей, чтобы не ошибиться с названием.
 */
export function ScoutTargetDialog({
  target,
  initialKind = "STREAMER",
  open,
  onOpenChange,
  onSaved,
}: {
  target: ScoutTarget | null
  initialKind?: ScoutTarget["kind"]
  open: boolean
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}) {
  const editing = Boolean(target)
  const [kind, setKind] = useState<ScoutTarget["kind"]>(target?.kind || initialKind)
  const [twitch, setTwitch] = useState(target?.twitchLogin || target?.twitchGame || target?.youtubeHandle || "")
  const [platform, setPlatform] = useState<ScoutTarget["platform"]>(target?.platform || "TWITCH")
  // YouTube-канал Twitch-стримера (второй источник)
  const [youtube, setYoutube] = useState(target?.platform === "TWITCH" ? target?.youtubeHandle || "" : "")
  const [games_, setGames_] = useState(target?.gameFilter.join(", ") || "")
  const [label, setLabel] = useState(target?.label || "")
  const [minViews, setMinViews] = useState(String(target?.minViews ?? 300))
  const [english, setEnglish] = useState(target ? target.languages.includes("EN") : true)
  const [notes, setNotes] = useState(target?.notes || "")
  const [designId, setDesignId] = useState<number | null>(target?.designId ?? null)
  const designs = useApi<Design[]>(open && target ? "/designs" : null, { refreshInterval: 0 })
  const [busy, setBusy] = useState(false)

  // Подсказки категорий Twitch
  const [query, setQuery] = useState("")
  const [games, setGames] = useState<TwitchGame[]>([])
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    if (kind !== "GAME" || editing || query.trim().length < 2) return
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        setGames(await api.searchTwitchGames(query))
      } catch {
        setGames([])
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query, kind, editing])

  const submit = async () => {
    setBusy(true)
    try {
      const common = {
        label: label.trim() || null,
        languages: english ? ["EN"] : [],
        notes: notes.trim() || null,
        ...(kind === "STREAMER" ? { gameFilter: games_.split(",").map((g) => g.trim()).filter(Boolean) } : { minViews: Math.max(0, Number(minViews) || 0) }),
      }
      if (target) {
        await api.updateScoutTarget(target.id, { ...common, designId, ...(target.kind === "STREAMER" && target.platform === "TWITCH" ? { youtube: youtube.trim() } : {}) })
        toast.success("Сохранено")
      } else {
        const created = await api.createScoutTarget({
          kind,
          twitch: twitch.trim(),
          ...(kind === "STREAMER" ? { platform } : {}),
          // Пусто — Studio сама поищет канал с таким же ником
          ...(kind === "STREAMER" && platform === "TWITCH" && youtube.trim() ? { youtube: youtube.trim() } : {}),
          ...common,
        })
        toast.success(`${kind === "GAME" ? "Игра" : "Стример"} «${created.title}» добавлен — Scout посмотрит в ближайший запуск`)
      }
      onSaved()
      onOpenChange(false)
    } catch (e) {
      toast.error(human(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Источник: ${target!.title}` : "Добавить источник"}</DialogTitle>
          <DialogDescription>
            {kind === "STREAMER"
              ? platform === "YOUTUBE"
                ? "Scout будет смотреть прошедшие эфиры этого YouTube-канала: где чат взорвался и какие куски чаще всего пересматривают."
                : "Scout будет смотреть свежие стримы этого канала: где чат взорвался и какие клипы нарезали зрители."
              : "Scout будет брать самые популярные клипы Twitch по этой игре — от любых стримеров."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {!editing && (
            <div className="grid grid-cols-2 gap-2">
              <KindButton active={kind === "STREAMER"} onClick={() => setKind("STREAMER")} icon={UserRound} title="Стример" text="Канал на Twitch или YouTube" />
              <KindButton active={kind === "GAME"} onClick={() => setKind("GAME")} icon={Gamepad2} title="Игра" text="Популярные клипы по игре" />
            </div>
          )}

          {kind === "STREAMER" && !editing && (
            <div className="grid gap-1.5">
              <Label>Где стримит</Label>
              <div className="flex gap-1.5">
                {(["TWITCH", "YOUTUBE"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatform(p)}
                    className={cn(
                      "rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset transition-colors",
                      platform === p ? "bg-primary/15 text-primary ring-primary/40" : "text-muted-foreground ring-border",
                    )}
                  >
                    {p === "TWITCH" ? "Twitch" : "YouTube"}
                  </button>
                ))}
              </div>
              <Input
                value={twitch}
                onChange={(e) => {
                  setTwitch(e.target.value)
                  // Вставил ссылку на YouTube — сам переключаем площадку
                  if (/youtube\.com|youtu\.be|^@/.test(e.target.value.trim())) setPlatform("YOUTUBE")
                  else if (/twitch\.tv/.test(e.target.value)) setPlatform("TWITCH")
                }}
                placeholder={platform === "YOUTUBE" ? "https://www.youtube.com/@DiazBiffle или @DiazBiffle" : "https://www.twitch.tv/joewo или просто joewo"}
                autoFocus
              />
            </div>
          )}

          {kind === "GAME" && !editing && (
            <div className="grid gap-1.5">
              <Label>Игра</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setTwitch("")
                  }}
                  placeholder="Начни писать: gta, warzone, fortnite…"
                  autoFocus
                />
              </div>
              {(searching || games.length > 0) && !twitch && (
                <div className="grid max-h-64 gap-1 overflow-y-auto rounded-lg border border-border bg-background/60 p-1">
                  {searching && <div className="p-2 text-xs text-muted-foreground">Ищу на Twitch…</div>}
                  {games.map((g) => (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => {
                        setTwitch(g.name)
                        setQuery(g.name)
                      }}
                      className="flex items-center gap-3 rounded-md p-1.5 text-left text-sm hover:bg-muted"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- обложки Twitch */}
                      {g.imageUrl ? <img src={g.imageUrl} alt="" className="h-12 w-9 rounded object-cover" /> : <div className="h-12 w-9 rounded bg-muted" />}
                      <span className="flex-1 font-medium">{g.name}</span>
                      <span className="text-xs text-muted-foreground">{fmtNum(g.viewers)} зрителей сейчас</span>
                    </button>
                  ))}
                </div>
              )}
              {twitch && <p className="text-xs text-primary">Выбрано: {twitch}</p>}
            </div>
          )}

          {kind === "STREAMER" && platform === "TWITCH" && (
            <div className="grid gap-1.5">
              <Label>YouTube-канал этого стримера (необязательно)</Label>
              <Input value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder={editing ? "https://www.youtube.com/@ник — пусто, чтобы не искать на YouTube" : "Пусто — Studio поищет канал с тем же ником"} />
              <p className="text-[11px] text-muted-foreground">Scout будет искать моменты и в эфирах на Twitch, и на YouTube.</p>
            </div>
          )}

          {kind === "STREAMER" && (
            <div className="grid gap-1.5">
              <Label>Только эти игры (необязательно)</Label>
              <Input value={games_} onChange={(e) => setGames_(e.target.value)} placeholder="Пусто — любые игры. Например: Warzone, GTA" />
              <p className="text-[11px] text-muted-foreground">Через запятую, можно часть названия. Пусто — Scout берёт стримы по любой игре.</p>
            </div>
          )}

          {kind === "GAME" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Мин. просмотров у клипа</Label>
                <Input type="number" min={0} value={minViews} onChange={(e) => setMinViews(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">Отсекает слабые клипы. Для новой игры можно меньше.</p>
              </div>
              <div className="grid gap-1.5">
                <Label>Надпись игры на клипе</Label>
                <Input value={label} onChange={(e) => setLabel(e.target.value.toUpperCase())} placeholder="авто из названия (GTA VI)" maxLength={20} />
                <p className="text-[11px] text-muted-foreground">Пилюля на панели клипа.</p>
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={english} onChange={(e) => setEnglish(e.target.checked)} />
            <span>
              Только на английском
              <span className="block text-xs text-muted-foreground">Субтитры и хуки у нас английские — другие языки лучше не брать.</span>
            </span>
          </label>

          {editing && (
            <div className="grid gap-1.5">
              <Label>Дизайн клипов</Label>
              <select
                value={designId ?? ""}
                onChange={(e) => setDesignId(e.target.value ? Number(e.target.value) : null)}
                className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
              >
                <option value="">По умолчанию (с вебкой / без — как на странице «Дизайны»)</option>
                {designs.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.needsWebcam ? "" : " — без вебки"}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-muted-foreground">Если у дизайна есть вебка, а в клипе её не нашлось, Studio возьмёт дизайн «без вебки».</p>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>Заметки (необязательно)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-14" placeholder="Например: только RP-моменты, без донатов" />
          </div>

          <p className="rounded-lg bg-muted/40 p-2.5 text-xs text-muted-foreground">
            Шаблон HypeCuts показывает вебку стримера. Studio находит её сама по лицу; клипы без вебки (аватар-VTuber, без камеры) Scout пропускает.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={busy || (!editing && !twitch.trim())}>
            {busy && <Loader2 className="animate-spin" />} {editing ? "Сохранить" : "Добавить"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function KindButton({
  active,
  onClick,
  icon: Icon,
  title,
  text,
}: {
  active: boolean
  onClick: () => void
  icon: React.ComponentType<{ className?: string }>
  title: string
  text: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors",
        active ? "border-primary/60 bg-primary/10" : "border-border hover:border-primary/30",
      )}
    >
      <Icon className={cn("mt-0.5 size-5", active ? "text-primary" : "text-muted-foreground")} />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  )
}
