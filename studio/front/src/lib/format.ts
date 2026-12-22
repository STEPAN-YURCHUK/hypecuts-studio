import type { ClipStatus, Platform, Post } from "./api"

export const TZ = "Europe/Kiev"

export const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso))

export const fmtDateTime = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", {
    timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso))

export const fmtDay = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso))

/** YYYY-MM-DD по Киеву — ключ дня в календаре. */
export const dayKey = (iso: string | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))

export const fmtAgo = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${s} с назад`
  if (s < 3600) return `${Math.round(s / 60)} мин назад`
  if (s < 86400) return `${Math.round(s / 3600)} ч назад`
  return fmtDateTime(iso)
}

export const fmtDuration = (ms: number | null) => (ms == null ? "—" : ms < 60000 ? `${(ms / 1000).toFixed(1)} с` : `${(ms / 60000).toFixed(1)} мин`)

export const CLIP_STATUS: Record<ClipStatus, { label: string; tone: Tone }> = {
  FOUND: { label: "Найден", tone: "muted" },
  RENDERED: { label: "Отрендерен", tone: "info" },
  IN_REVIEW: { label: "На модерации", tone: "warn" },
  REJECTED: { label: "На переделке", tone: "danger" },
  APPROVED: { label: "Одобрен", tone: "brand" },
  SCHEDULED: { label: "Запланирован", tone: "info" },
  POSTED: { label: "Вышел", tone: "ok" },
  MEASURED: { label: "Измерен", tone: "ok" },
  DISCARDED: { label: "Отброшен", tone: "muted" },
  FAILED: { label: "Ошибка", tone: "danger" },
}

export const POST_STATUS: Record<Post["status"], { label: string; tone: Tone }> = {
  PLANNED: { label: "в плане", tone: "muted" },
  UPLOADING: { label: "заливка", tone: "info" },
  SCHEDULED: { label: "в Posty", tone: "info" },
  POSTED: { label: "вышел", tone: "ok" },
  FAILED: { label: "ошибка", tone: "danger" },
  CANCELLED: { label: "отменён", tone: "muted" },
}

export const PLATFORM: Record<Platform, { short: string; label: string; className: string }> = {
  TIKTOK: { short: "TT", label: "TikTok", className: "bg-pink-500/15 text-pink-300 ring-pink-400/30" },
  INSTAGRAM: { short: "IG", label: "Instagram", className: "bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-400/30" },
  YOUTUBE: { short: "YT", label: "YouTube", className: "bg-red-500/15 text-red-300 ring-red-400/30" },
}

export type Tone = "muted" | "info" | "warn" | "danger" | "ok" | "brand"

export const TONE_CLASS: Record<Tone, string> = {
  muted: "bg-muted text-muted-foreground ring-border",
  info: "bg-sky-500/15 text-sky-300 ring-sky-400/30",
  warn: "bg-amber-500/15 text-amber-300 ring-amber-400/30",
  danger: "bg-red-500/15 text-red-300 ring-red-400/30",
  ok: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30",
  brand: "bg-primary/15 text-primary ring-primary/30",
}

/** Что сейчас делает Editor с клипом (clip.meta.editorStage). */
export const EDITOR_STAGE: Record<string, string> = {
  queued: "в очереди Editor",
  analysing: "Editor слушает и смотрит окно",
  deciding: "Editor выбирает момент",
  rendering: "рендер",
  checking: "Editor проверяет кадры",
  redoing: "Editor переделывает",
  review: "на модерации",
  discarded: "отбракован",
}

/** Категориальные цвета площадок для графиков — проверены валидатором (тёмная тема, CVD). */
export const PLATFORM_COLOR: Record<Platform, string> = {
  TIKTOK: "#6E9A0C",
  INSTAGRAM: "#E0478A",
  YOUTUBE: "#3E8BE0",
}

export const fmtNum = (n: number | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("ru-RU").format(n))
export const fmtMoney = (cents: number) => `$${(cents / 100).toFixed(2)}`

/** 562629 → «563K», 1234567 → «1.2M». */
export const fmtTokens = (n: number | null | undefined) => {
  if (n == null) return "—"
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`
  return String(n)
}

/** «через 2 ч 15 мин» / «через 40 мин». */
export const fmtIn = (iso: string | null) => {
  if (!iso) return "—"
  const m = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000))
  if (m < 60) return `через ${m} мин`
  const h = Math.floor(m / 60)
  if (h < 48) return `через ${h} ч ${m % 60} мин`
  return `через ${Math.round(h / 24)} дн`
}

/** Сколько идёт: «1:24». */
export const fmtElapsed = (iso: string, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** «claude-opus-5-5» → «Opus 5.5», «sonnet» → «Sonnet». */
export const fmtModel = (id: string | null | undefined) => {
  if (!id) return "—"
  const m = /(opus|sonnet|haiku|fable)[-_]?(\d+(?:[-.]\d+)?)?/i.exec(id)
  if (!m) return id
  const family = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
  return m[2] ? `${family} ${m[2].replace("-", ".")}` : family
}

/** Цвет пилюли модели: Opus — дорогая, Sonnet — средняя, Haiku — дешёвая. */
export const MODEL_TONE = (id: string | null | undefined): Tone => (/opus|fable/i.test(id || "") ? "brand" : /haiku/i.test(id || "") ? "muted" : "info")
