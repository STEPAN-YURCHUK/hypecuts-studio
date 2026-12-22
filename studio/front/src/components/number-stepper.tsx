"use client"

import { Minus, Plus } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Выбор числа без нативного input[type=number]: быстрые пресеты + «− N +».
 * value null — «авто» (если передан autoLabel).
 */
export function NumberStepper({
  value,
  onChange,
  min,
  max,
  presets,
  autoLabel,
  format = (n) => String(n),
}: {
  value: number | null
  onChange: (v: number | null) => void
  min: number
  max: number
  presets?: number[]
  autoLabel?: string
  format?: (n: number) => string
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const step = (d: number) => onChange(clamp((value ?? (d > 0 ? min - 1 : min + 1)) + d))

  const chip = (active: boolean) =>
    cn(
      "h-8 rounded-lg border px-2 text-xs font-medium tabular-nums transition-colors",
      active ? "border-primary/60 bg-primary/15 text-foreground" : "border-border bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-foreground",
    )

  return (
    <div className="grid gap-2">
      <div className="flex h-9 items-center rounded-lg border border-border bg-card/60">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={value !== null && value <= min}
          className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"
          aria-label="Меньше"
        >
          <Minus className="size-4" />
        </button>
        <span className="flex-1 text-center text-sm font-semibold tabular-nums">{value === null ? autoLabel : format(value)}</span>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={value !== null && value >= max}
          className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"
          aria-label="Больше"
        >
          <Plus className="size-4" />
        </button>
      </div>
      {(presets?.length || autoLabel) && (
        <div className="flex flex-wrap gap-1.5">
          {autoLabel && (
            <button type="button" className={chip(value === null)} onClick={() => onChange(null)}>
              авто
            </button>
          )}
          {presets?.map((p) => (
            <button key={p} type="button" className={chip(value === p)} onClick={() => onChange(p)}>
              {format(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
