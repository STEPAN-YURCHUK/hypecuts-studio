"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Check, Loader2, Plus, Send, Trash2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Pill } from "@/components/pill"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Design, type DesignSpec } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Умолчания — как в _work/design_clip.py: форма показывает итоговые значения. */
const DEFAULT: DesignSpec = {
  layout: "panel",
  accent: "#C8FF2E",
  background: { type: "grid", color: "#0A0C0A", color2: "#14261A", glow: true },
  panel: { height: 628 },
  hook: { color: "#FFFFFF", color2: null, size: 84, italic: true, decor: true, second: true, stroke: 8, strokeColor: "#000000" },
  pills: { show: true, items: [{ text: "DAILY CLIPS", style: "pink" }, { text: "{platform}", style: "outline" }, { text: "{game}", style: "accent" }] },
  webcam: { enabled: true, position: "left", scale: 1, radius: 14, border: true, height: 640 },
  info: { show: true },
  gameplay: { cropWidth: 950, offsetX: 0 },
  subtitles: { show: true, y: null, size: 86, highlight: null },
  killCounter: { show: true },
  bottomLine: true,
}

function full(spec: Partial<DesignSpec>): DesignSpec {
  const out = structuredClone(DEFAULT) as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(spec || {})) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...(out[k] as object), ...v } : v
  }
  return out as unknown as DesignSpec
}

const CHAT_EXAMPLES = ["Вебку справа и побольше", "Фон тёмно-синий градиент, акцент голубой", "Убери пилюли, хук крупнее", "Субтитры повыше и жёлтым"]

export default function DesignEditorPage() {
  const { id } = useParams<{ id: string }>()
  const designId = Number(id)
  const { data, mutate } = useApi<Design>(`/designs/${designId}`, { refreshInterval: 0 })
  const [spec, setSpec] = useState<DesignSpec | null>(null)
  const [saving, setSaving] = useState(false)
  const [imgLoading, setImgLoading] = useState(true)
  const [draftUrl, setDraftUrl] = useState<string | null>(null)
  const [clipId, setClipId] = useState("")
  const [message, setMessage] = useState("")
  const [chatBusy, setChatBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const chatEnd = useRef<HTMLDivElement>(null)

  // Загрузка и сохранение — форма = сохранённый дизайн (пока нет несохранённых правок)
  const [loadedAt, setLoadedAt] = useState("")
  if (data && data.updatedAt !== loadedAt) {
    setLoadedAt(data.updatedAt)
    setSpec(full(data.spec))
    setDraftUrl(null)
  }

  const saved = data ? full(data.spec) : null
  const dirty = Boolean(spec && saved && JSON.stringify(spec) !== JSON.stringify(saved))

  useEffect(() => chatEnd.current?.scrollIntoView({ block: "nearest" }), [data?.chat?.length])

  // Несохранённые правки — не терять при уходе со страницы
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const readOnly = Boolean(data?.builtin)

  /** Превью черновика — через 0.7 с после последней правки (сохраняет только кнопка). */
  const redrawDraft = (next: DesignSpec) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      setImgLoading(true)
      try {
        const clip = Number((document.getElementById("design-clip-id") as HTMLInputElement | null)?.value) || null
        setDraftUrl(await api.designDraftPreview(designId, next, clip))
      } catch {
        setImgLoading(false)
        toast.error("Превью не отрисовалось")
      }
    }, 700)
  }

  const change = (patch: (s: DesignSpec) => void) => {
    if (!spec || readOnly) return
    const next = structuredClone(spec)
    patch(next)
    setSpec(next)
    redrawDraft(next)
  }

  const save = async () => {
    if (!spec) return
    setSaving(true)
    try {
      const d = await api.updateDesign(designId, { spec })
      await mutate(d, false)
      toast.success("Дизайн сохранён — новые клипы будут в нём")
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Не сохранилось")
    } finally {
      setSaving(false)
    }
  }

  const cancel = () => {
    if (!saved) return
    setSpec(saved)
    setDraftUrl(null)
    setImgLoading(true)
  }

  const send = async (text: string) => {
    if (!text.trim() || !spec || !data) return
    setChatBusy(true)
    try {
      const r = await api.designChat(designId, text.trim(), spec)
      setMessage("")
      await mutate({ ...data, chat: r.chat }, false)
      setLoadedAt(data.updatedAt)
      const next = full(r.spec)
      setSpec(next)
      // Просьба в чате = решение: сохраняем сразу, иначе правка живёт только в черновике и теряется
      if (JSON.stringify(next) !== JSON.stringify(full(data.spec))) {
        const d = await api.updateDesign(designId, { spec: next })
        await mutate({ ...d, chat: r.chat }, false)
        setLoadedAt(d.updatedAt)
        toast.success("Изменения из чата сохранены")
      }
      redrawDraft(next)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Бэк не отвечает")
    } finally {
      setChatBusy(false)
    }
  }

  const makeDefault = async (kind: "webcam" | "no_webcam") => {
    try {
      await api.setDefaultDesign(designId, kind)
      toast.success(kind === "webcam" ? "Теперь так оформляются клипы с вебкой" : "Теперь так оформляются клипы без вебки")
      mutate()
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : ""
      toast.error(msg === "design_has_no_webcam" ? "В этом дизайне вебка выключена" : msg === "design_needs_webcam" ? "В этом дизайне есть вебка — для клипов без вебки выключи её" : msg || "Ошибка")
    }
  }

  if (!data || !spec) return <Skeleton className="h-[80vh]" />

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href="/designs" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-5" />
        </Link>
        <Input
          defaultValue={data.name}
          disabled={readOnly}
          onBlur={(e) => e.target.value.trim() !== data.name && api.updateDesign(designId, { name: e.target.value }).then(() => mutate())}
          className="h-10 max-w-sm border-transparent bg-transparent text-xl font-black hover:border-border"
        />
        {readOnly && <Pill tone="brand">утверждён — только просмотр</Pill>}
        {data.defaultFor && <Pill tone="ok">по умолчанию {data.defaultFor === "webcam" ? "с вебкой" : "без вебки"}</Pill>}
        {!readOnly && (
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={save} disabled={!dirty || saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Check />} Сохранить
            </Button>
            {dirty && (
              <Button size="sm" variant="ghost" onClick={cancel} disabled={saving}>
                <Undo2 /> Отменить
              </Button>
            )}
            {dirty && <span className="text-xs text-amber-300">есть несохранённые изменения</span>}
          </div>
        )}
        <div className="ml-auto flex gap-2">
          {data.defaultFor !== "webcam" && saved?.webcam.enabled && (
            <Button size="sm" variant="outline" onClick={() => makeDefault("webcam")}>
              По умолчанию для клипов с вебкой
            </Button>
          )}
          {data.defaultFor !== "no_webcam" && !saved?.webcam.enabled && !readOnly && (
            <Button size="sm" variant="outline" onClick={() => makeDefault("no_webcam")}>
              По умолчанию для клипов без вебки
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(280px,380px)_1fr]">
        {/* Превью */}
        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- кадр рендерит бэк */}
            <img
              key={`${draftUrl || data.updatedAt}-${clipId}`}
              src={draftUrl || api.designPreviewUrl(designId, data.updatedAt, Number(clipId) || null)}
              alt=""
              className="size-full object-cover"
              onLoad={() => setImgLoading(false)}
              onError={() => {
                setImgLoading(false)
                toast.error("Превью не отрисовалось — проверь номер клипа")
              }}
            />
            {imgLoading && (
              <div className="absolute inset-0 grid place-items-center bg-background/40">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            Показать на клипе №
            <Input
              value={clipId}
              onChange={(e) => {
                setClipId(e.target.value.replace(/\D/g, ""))
                if (dirty && spec) redrawDraft(spec)
              }}
              id="design-clip-id"
              placeholder="образец"
              className="h-7 w-24 text-xs"
            />
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {dirty ? "На превью — несохранённый вариант. " : ""}Субтитры на превью — образец. Сохранённые изменения применяются к новым клипам; готовый клип перерисуется, если сменить ему дизайн на модерации.
          </p>
        </div>

        <div className="grid content-start gap-5">
          {/* Чат */}
          {!readOnly && (
            <section className="rounded-xl border border-primary/30 bg-card p-4">
              <h2 className="mb-1 text-sm font-bold">Настроить через чат</h2>
              <p className="mb-3 text-xs text-muted-foreground">Напиши по-русски, что поменять — агент поправит настройки и превью. Понравится — нажми «Сохранить».</p>
              {data.chat.length > 0 && (
                <div className="mb-3 grid max-h-64 gap-2 overflow-y-auto pr-1 text-sm">
                  {data.chat.map((m, i) => (
                    <div key={i} className={cn("max-w-[85%] rounded-lg px-3 py-2", m.role === "user" ? "ml-auto bg-primary/15" : "bg-muted/50 text-muted-foreground")}>
                      {m.text}
                    </div>
                  ))}
                  <div ref={chatEnd} />
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !chatBusy && send(message)}
                  placeholder="Например: вебку справа, фон синий"
                  disabled={chatBusy}
                />
                <Button onClick={() => send(message)} disabled={chatBusy || !message.trim()}>
                  {chatBusy ? <Loader2 className="animate-spin" /> : <Send />}
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CHAT_EXAMPLES.map((ex) => (
                  <button key={ex} type="button" onClick={() => send(ex)} disabled={chatBusy} className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground">
                    {ex}
                  </button>
                ))}
              </div>
            </section>
          )}

          <fieldset disabled={readOnly} className={cn("grid gap-5", readOnly && "opacity-60")}>
            <Section title="Раскладка">
              <Choice
                value={spec.layout}
                options={[
                  ["panel", "Панель сверху", "Хук и вебка в панели, геймплей ниже"],
                  ["full", "Весь экран", "Геймплей на весь кадр, хук и вебка поверх"],
                  ["stack", "Стопка", "Вебка сверху, геймплей снизу — игру ничего не закрывает; ник и хук на стыке"],
                  ["float", "Карточка", "Геймплей на весь кадр, вебка карточкой сверху с HUD внутри, счётчик киллов"],
                ]}
                onChange={(v) => change((s) => (s.layout = v as DesignSpec["layout"]))}
              />
              {spec.layout === "stack" && (
                <Slider label="Высота вебки" value={spec.webcam.height} min={480} max={860} step={10} suffix=" px" onChange={(v) => change((s) => (s.webcam.height = v))} />
              )}
              {spec.layout === "float" && (
                <>
                  <Slider label="Ширина карточки" value={spec.webcam.width ?? 960} min={600} max={1040} step={10} suffix=" px" onChange={(v) => change((s) => (s.webcam.width = v))} />
                  <Slider label="Отступ карточки сверху" value={spec.webcam.y ?? 150} min={60} max={500} step={10} suffix=" px" onChange={(v) => change((s) => (s.webcam.y = v))} />
                </>
              )}
              {spec.layout === "panel" && (
                <Slider label="Высота панели" value={spec.panel.height} min={360} max={900} step={10} suffix=" px" onChange={(v) => change((s) => (s.panel.height = v))} />
              )}
              {spec.layout === "panel" && (
              <Slider
                label="Приближение геймплея"
                hint="меньше ширина выреза — крупнее"
                value={spec.gameplay.cropWidth}
                min={600}
                max={1400}
                step={10}
                suffix=" px"
                onChange={(v) => change((s) => (s.gameplay.cropWidth = v))}
              />
              )}
              <Slider label="Сдвиг геймплея" value={spec.gameplay.offsetX} min={-600} max={600} step={10} suffix=" px" onChange={(v) => change((s) => (s.gameplay.offsetX = v))} />
            </Section>

            <Section title="Вебка">
              <Toggle label="Показывать вебку" checked={spec.webcam.enabled} onChange={(v) => change((s) => (s.webcam.enabled = v))} />
              {spec.webcam.enabled && (
                <>
                  <Choice
                    value={spec.webcam.position}
                    options={[
                      ["left", "Слева", ""],
                      ["center", "По центру", ""],
                      ["right", "Справа", ""],
                    ]}
                    onChange={(v) => change((s) => (s.webcam.position = v as DesignSpec["webcam"]["position"]))}
                  />
                  <Slider label="Размер" value={Math.round(spec.webcam.scale * 100)} min={60} max={150} step={5} suffix="%" onChange={(v) => change((s) => (s.webcam.scale = v / 100))} />
                  <Slider label="Скругление" value={spec.webcam.radius} min={0} max={60} step={2} suffix=" px" onChange={(v) => change((s) => (s.webcam.radius = v))} />
                  <Toggle label="Рамка цветом акцента" checked={spec.webcam.border} onChange={(v) => change((s) => (s.webcam.border = v))} />
                </>
              )}
            </Section>

            <Section title="Цвета и фон">
              <ColorRow label="Акцент" value={spec.accent} onChange={(v) => change((s) => (s.accent = v))} />
              <Choice
                value={spec.background.type}
                options={[
                  ["grid", "Сетка", ""],
                  ["solid", "Цвет", ""],
                  ["gradient", "Градиент", ""],
                  ["blur", "Размытый геймплей", ""],
                ]}
                onChange={(v) => change((s) => (s.background.type = v as DesignSpec["background"]["type"]))}
              />
              {spec.background.type !== "blur" && <ColorRow label="Фон" value={spec.background.color} onChange={(v) => change((s) => (s.background.color = v))} />}
              {spec.background.type === "gradient" && <ColorRow label="Фон снизу" value={spec.background.color2} onChange={(v) => change((s) => (s.background.color2 = v))} />}
              {spec.background.type !== "blur" && <Toggle label="Свечение акцентом" checked={spec.background.glow} onChange={(v) => change((s) => (s.background.glow = v))} />}
              {spec.layout === "panel" && <Toggle label="Линия под геймплеем" checked={spec.bottomLine} onChange={(v) => change((s) => (s.bottomLine = v))} />}
            </Section>

            <Section title="Хук">
              <ColorRow label="Строка 1" value={spec.hook.color} onChange={(v) => change((s) => (s.hook.color = v))} />
              <ColorRow label="Строка 2" value={spec.hook.color2 || spec.accent} onChange={(v) => change((s) => (s.hook.color2 = v))} />
              <Slider label="Размер" value={spec.hook.size} min={48} max={110} step={2} suffix=" px" onChange={(v) => change((s) => (s.hook.size = v))} />
              <Toggle label="Курсив" checked={spec.hook.italic} onChange={(v) => change((s) => (s.hook.italic = v))} />
              {(spec.layout === "stack" || spec.layout === "float") && (
                <Slider label="Обводка хука" value={spec.hook.stroke} min={0} max={16} step={1} suffix=" px" onChange={(v) => change((s) => (s.hook.stroke = v))} />
              )}
              <Toggle label="Вторая строка хука" checked={spec.hook.second} onChange={(v) => change((s) => (s.hook.second = v))} />
              {(spec.layout === "stack" || spec.layout === "float") && (
                <Slider label="Показывать хук (0 — весь клип)" value={spec.hook.seconds ?? 0} min={0} max={15} step={1} suffix=" с" onChange={(v) => change((s) => (s.hook.seconds = v))} />
              )}
              {spec.layout === "panel" && <Toggle label="Полоски по бокам" checked={spec.hook.decor} onChange={(v) => change((s) => (s.hook.decor = v))} />}
            </Section>

            <Section title="Пилюли">
              <Toggle label="Показывать" checked={spec.pills.show} onChange={(v) => change((s) => (s.pills.show = v))} />
              {spec.pills.show && (
                <div className="grid gap-2">
                  {spec.pills.items.map((it, i) => (
                    <div key={i} className="flex gap-2">
                      <Input value={it.text} maxLength={24} onChange={(e) => change((s) => (s.pills.items[i].text = e.target.value))} className="h-8 text-sm" />
                      <select
                        value={it.style}
                        onChange={(e) => change((s) => (s.pills.items[i].style = e.target.value as typeof it.style))}
                        className="h-8 rounded-md border border-input bg-transparent px-2 text-sm"
                      >
                        <option value="pink">розовая</option>
                        <option value="outline">серая рамка</option>
                        <option value="accent">рамка акцентом</option>
                        <option value="solid">заливка акцентом</option>
                      </select>
                      <Button variant="ghost" size="icon" className="size-8" onClick={() => change((s) => s.pills.items.splice(i, 1))}>
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {spec.pills.items.length < 4 && (
                    <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => change((s) => s.pills.items.push({ text: "{game}", style: "accent" }))}>
                      <Plus /> Пилюля
                    </Button>
                  )}
                  <p className="text-[11px] text-muted-foreground">{"{platform}"} — Twitch/YouTube, {"{game}"} — игра клипа.</p>
                </div>
              )}
            </Section>

            <Section title="Остальное">
              <Toggle label="Ник стримера и HypeCuts" checked={spec.info.show} onChange={(v) => change((s) => (s.info.show = v))} />
              <Toggle label="Сочнее цвета геймплея" checked={spec.gameplay.grade ?? false} onChange={(v) => change((s) => (s.gameplay.grade = v))} />
              <Toggle label="Субтитры" checked={spec.subtitles.show} onChange={(v) => change((s) => (s.subtitles.show = v))} />
              {spec.subtitles.show && (
                <>
                  <Slider label="Размер субтитров" value={spec.subtitles.size} min={50} max={120} step={2} suffix=" px" onChange={(v) => change((s) => (s.subtitles.size = v))} />
                  <Slider
                    label="Высота субтитров"
                    hint="0 — автоматически"
                    value={spec.subtitles.y ?? 0}
                    min={0}
                    max={1800}
                    step={20}
                    suffix=" px"
                    onChange={(v) => change((s) => (s.subtitles.y = v < 300 ? null : v))}
                  />
                </>
              )}
              <Toggle label="Счётчик киллов" checked={spec.killCounter.show} onChange={(v) => change((s) => (s.killCounter.show = v))} />
            </Section>
          </fieldset>
        </div>
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold">{title}</h2>
      {children}
    </section>
  )
}

function Choice({ value, options, onChange }: { value: string; options: [string, string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label, hint]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn("rounded-lg border px-3 py-2 text-left text-sm", value === v ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/30")}
        >
          <span className="block font-semibold">{label}</span>
          {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function Slider({ label, hint, value, min, max, step, suffix, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-sm">
        <Label className="font-normal">
          {label}
          {hint && <span className="ml-1 text-[11px] text-muted-foreground">({hint})</span>}
        </Label>
        <span className="font-mono text-xs text-muted-foreground">
          {value}
          {suffix}
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-[var(--primary)]" />
    </div>
  )
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-8 cursor-pointer rounded border border-border bg-transparent" />
      <span>{label}</span>
      <span className="font-mono text-xs text-muted-foreground">{value}</span>
    </div>
  )
}
