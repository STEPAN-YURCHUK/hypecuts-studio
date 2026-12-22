"use client"

import { useMemo, useState } from "react"
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useApi } from "@/hooks/use-api"
import { api, ApiError, type Campaign, type CampaignInput, type Platform, type SourceFile } from "@/lib/api"
import { PLATFORM } from "@/lib/format"
import { cn } from "@/lib/utils"

const PLATFORMS: Platform[] = ["TIKTOK", "INSTAGRAM", "YOUTUBE"]

const ERRORS: Record<string, string> = {
  campaign_sources_required: "Выбери футаж: файлы или папку",
  campaign_split_needs_labels: "Для сплита нужны подписи верха и низа",
  campaign_length_invalid: "Минимальная длина больше максимальной",
  campaign_cr_link_invalid: "Не нашёл id кампании в ссылке Content Rewards",
  not_valid_data: "Проверь поля формы",
}

const explain = (e: unknown) => {
  if (!(e instanceof ApiError)) return "Бэк не отвечает"
  const [key, extra] = e.message.split(":")
  if (key === "campaign_source_missing") return `Нет такого файла/папки: ${extra}`
  if (key === "campaign_key_taken") return `Кампания с ключом ${extra} уже есть`
  return ERRORS[key] || e.message
}

const EMPTY: CampaignInput = {
  title: "",
  active: true,
  crCampaign: "",
  platforms: ["TIKTOK", "INSTAGRAM"],
  rates: {},
  layout: "single",
  sources: { files: [] },
  overviewFps: 0.5,
  game: null,
  header: "",
  tagline: "",
  labels: null,
  cta: null,
  minSec: 15,
  maxSec: 30,
  stock: 3,
  rules: [],
  keywords: [],
  notes: "",
}

/** Создать / изменить кампанию Content Rewards. */
export function CampaignForm({ campaign, open, onOpenChange, onSaved }: { campaign?: Campaign | null; open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => void }) {
  const files = useApi<SourceFile[]>(open ? "/sources/files" : null, { refreshInterval: 0 })
  const [form, setForm] = useState<CampaignInput>(() => toInput(campaign))
  const [rulesText, setRulesText] = useState(() => (campaign?.rules || []).join("\n"))
  const [keywordsText, setKeywordsText] = useState(() => (campaign?.keywords || []).join(", "))
  const [sourceMode, setSourceMode] = useState<"files" | "dir">(campaign?.sources?.dir ? "dir" : "files")
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof CampaignInput>(key: K, value: CampaignInput[K]) => setForm((f) => ({ ...f, [key]: value }))

  // Футаж кампаний — не окна Scout и не клипы стримеров
  const footage = useMemo(() => (files.data || []).filter((f) => !/\/scout\//.test(f.path)), [files.data])
  const dirs = useMemo(() => [...new Set(footage.map((f) => f.path.split("/").slice(0, -1).join("/")).filter((d) => d && d !== "исходники"))].sort(), [footage])

  const save = async () => {
    setBusy(true)
    try {
      const body: CampaignInput = {
        ...form,
        sources: sourceMode === "dir" ? { dir: form.sources.dir } : { files: form.sources.files || [] },
        rules: rulesText.split("\n").map((r) => r.trim()).filter(Boolean),
        keywords: keywordsText.split(",").map((k) => k.trim()).filter(Boolean),
        labels: form.layout === "split" ? form.labels || ["GOOD", "EVIL"] : null,
        cta: form.cta && (form.cta[0] || form.cta[1]) ? form.cta : null,
        header: form.header || null,
        game: form.game || null,
        notes: form.notes || null,
      }
      if (campaign) await api.updateCampaign(campaign.id, body)
      else await api.createCampaign(body)
      toast.success(campaign ? "Кампания сохранена" : "Кампания добавлена — утром Editor сделает первые клипы")
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(explain(e))
    } finally {
      setBusy(false)
    }
  }

  const rate = (p: Platform) => form.rates[p] || { cpmCents: 0, minPayoutCents: 0 }
  const setRate = (p: Platform, field: "cpmCents" | "minPayoutCents", dollars: string) =>
    set("rates", { ...form.rates, [p]: { ...rate(p), [field]: Math.round((Number(dollars) || 0) * 100) } })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{campaign ? `Кампания: ${campaign.title}` : "Новая кампания"}</DialogTitle>
          <DialogDescription>Платная кампания Content Rewards: Editor собирает монтаж из её официального футажа, Studio публикует и сабмитит сам.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5">
          <Section title="Основное">
            <Field label="Название">
              <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Call of Duty: Warzone Season 2" />
            </Field>
            <Field label="Ссылка на кампанию в Content Rewards" hint="Нужна для автосабмита. Можно вставить ссылку целиком.">
              <Input value={form.crCampaign || ""} onChange={(e) => set("crCampaign", e.target.value)} placeholder="https://contentrewards.com/c/campaigns/…" />
            </Field>
          </Section>

          <Section title="Площадки и ставки" hint="Куда публиковать и сколько платят за 1 000 просмотров.">
            {PLATFORMS.map((p) => {
              const on = form.platforms.includes(p)
              return (
                <div key={p} className="flex flex-wrap items-center gap-3">
                  <label className="flex w-32 items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => set("platforms", on ? form.platforms.filter((x) => x !== p) : [...form.platforms, p])}
                      className="size-4 accent-[var(--primary)]"
                    />
                    {PLATFORM[p].label}
                  </label>
                  {on && (
                    <>
                      <MoneyInput label="$ за 1K" value={rate(p).cpmCents / 100} onChange={(v) => setRate(p, "cpmCents", v)} />
                      <MoneyInput label="мин. выплата $" value={rate(p).minPayoutCents / 100} onChange={(v) => setRate(p, "minPayoutCents", v)} />
                    </>
                  )}
                </div>
              )
            })}
          </Section>

          <Section title="Шаблон клипа">
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice active={form.layout === "single"} onClick={() => set("layout", "single")} title="Монтаж" text="Сцены из трейлера/футажа по очереди, крупно, с подписью к каждой" />
              <Choice active={form.layout === "split"} onClick={() => set("layout", "split")} title="Сплит сверху/снизу" text="Две сцены одновременно (как GOOD / EVIL у How to God)" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Плашка" hint="Например, SEASON 1 OUT NOW">
                <Input value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
              </Field>
              {form.layout === "single" ? (
                <Field label="Надпись над хуком" hint="Например, CALL OF DUTY · WARZONE">
                  <Input value={form.header || ""} onChange={(e) => set("header", e.target.value)} />
                </Field>
              ) : (
                <Field label="Подписи верха и низа">
                  <div className="flex gap-2">
                    <Input value={form.labels?.[0] || "GOOD"} onChange={(e) => set("labels", [e.target.value, form.labels?.[1] || "EVIL"])} />
                    <Input value={form.labels?.[1] || "EVIL"} onChange={(e) => set("labels", [form.labels?.[0] || "GOOD", e.target.value])} />
                  </div>
                </Field>
              )}
            </div>
            <Field label="Призыв в конце (необязательно)" hint="Две строки на последние 2.6 с, например Search HOW TO GOD / on the Meta Quest store">
              <div className="flex gap-2">
                <Input value={form.cta?.[0] || ""} onChange={(e) => set("cta", [e.target.value, form.cta?.[1] || ""])} placeholder="строка 1" />
                <Input value={form.cta?.[1] || ""} onChange={(e) => set("cta", [form.cta?.[0] || "", e.target.value])} placeholder="строка 2" />
              </div>
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Мин. длина, с">
                <Input type="number" value={form.minSec} onChange={(e) => set("minSec", Number(e.target.value))} />
              </Field>
              <Field label="Макс. длина, с">
                <Input type="number" value={form.maxSec} onChange={(e) => set("maxSec", Number(e.target.value))} />
              </Field>
              <Field label="Держать клипов" hint="утром добирает">
                <Input type="number" value={form.stock} onChange={(e) => set("stock", Number(e.target.value))} />
              </Field>
            </div>
          </Section>

          <Section title="Официальный футаж" hint="Из чего Editor собирает клипы. Положи файлы в папку исходники/ на Маке.">
            <div className="flex gap-2 text-sm">
              <Choice small active={sourceMode === "files"} onClick={() => setSourceMode("files")} title="Отдельные файлы" />
              <Choice small active={sourceMode === "dir"} onClick={() => setSourceMode("dir")} title="Вся папка" />
            </div>
            {sourceMode === "dir" ? (
              <select
                className="h-9 rounded-lg border border-input bg-input/30 px-2.5 text-sm"
                value={form.sources.dir || ""}
                onChange={(e) => set("sources", { dir: e.target.value })}
              >
                <option value="">— выбери папку —</option>
                {dirs.map((d) => (
                  <option key={d} value={d}>
                    {d.replace(/^исходники\//, "")}
                  </option>
                ))}
              </select>
            ) : (
              <div className="max-h-44 overflow-y-auto rounded-lg border border-border p-2">
                {!files.data && <div className="text-xs text-muted-foreground">загружаю…</div>}
                {footage.map((f) => {
                  const on = form.sources.files?.includes(f.path)
                  return (
                    <label key={f.path} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/40">
                      <input
                        type="checkbox"
                        checked={Boolean(on)}
                        onChange={() => set("sources", { files: on ? form.sources.files?.filter((x) => x !== f.path) : [...(form.sources.files || []), f.path] })}
                        className="accent-[var(--primary)]"
                      />
                      <span className="truncate">{f.path.replace(/^исходники\//, "")}</span>
                      <span className="ml-auto shrink-0 text-muted-foreground">{f.sizeMb} МБ</span>
                    </label>
                  )
                })}
              </div>
            )}
          </Section>

          <Section title="Правила для Editor" hint="Что требует кампания: подпись, хештеги, что нельзя. По строке на правило (лучше по-английски — так агент точнее).">
            <Textarea value={rulesText} onChange={(e) => setRulesText(e.target.value)} className="min-h-28 font-mono text-xs" placeholder={'Caption must include #Ad as the first hashtag\nNo own music, no AI voice'} />
            <Field label="Ключевые слова в подписи" hint="Через запятую — по ним Studio узнаёт посты этой кампании при импорте из Posty">
              <Input value={keywordsText} onChange={(e) => setKeywordsText(e.target.value)} placeholder="#ad, @callofduty" />
            </Field>
            <Field label="Заметки">
              <Textarea value={form.notes || ""} onChange={(e) => set("notes", e.target.value)} className="min-h-14" />
            </Field>
          </Section>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={save} disabled={busy || form.title.trim().length < 2 || !form.platforms.length}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />} {campaign ? "Сохранить" : "Добавить кампанию"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function toInput(c?: Campaign | null): CampaignInput {
  if (!c) return EMPTY
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, key, crCampaignId, stats, ...rest } = c
  return { ...rest, crCampaign: crCampaignId || "" }
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <div>
        <div className="text-sm font-semibold">{title}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

function MoneyInput({ label, value, onChange }: { label: string; value: number; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <Input type="number" step="0.01" min={0} defaultValue={value || ""} onChange={(e) => onChange(e.target.value)} className="h-8 w-20" />
    </label>
  )
}

function Choice({ active, onClick, title, text, small }: { active: boolean; onClick: () => void; title: string; text?: string; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("rounded-lg border text-left transition-colors", small ? "px-3 py-1.5" : "p-3", active ? "border-primary bg-primary/10" : "border-border hover:bg-muted/40")}
    >
      <div className="text-sm font-semibold">{title}</div>
      {text && <div className="text-xs text-muted-foreground">{text}</div>}
    </button>
  )
}
