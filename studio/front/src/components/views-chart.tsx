"use client"

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { AnalyticsOverview, Platform } from "@/lib/api"
import { PLATFORM, PLATFORM_COLOR, fmtNum } from "@/lib/format"

const SERIES: Platform[] = ["TIKTOK", "INSTAGRAM", "YOUTUBE"]
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })

/** Просмотры по дню выхода, по площадкам. Легенда всегда (3 серии), подписи в тултипе. */
export function ViewsChart({ data }: { data: AnalyticsOverview["daily"] }) {
  if (!data.length) return <div className="grid h-64 place-items-center text-sm text-muted-foreground">статистики пока нет</div>
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="24%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => fmtNum(v)} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              return (
                <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                  <div className="mb-1 font-semibold">{dayLabel(String(label))}</div>
                  {payload.map((p) => (
                    <div key={String(p.dataKey)} className="flex items-center gap-2">
                      <span className="size-2 rounded-sm" style={{ background: PLATFORM_COLOR[p.dataKey as Platform] }} />
                      <span className="text-muted-foreground">{PLATFORM[p.dataKey as Platform].label}</span>
                      <span className="ml-auto font-mono text-foreground">{fmtNum(Number(p.value))}</span>
                    </div>
                  ))}
                </div>
              )
            }}
          />
          <Legend
            iconType="square"
            iconSize={8}
            formatter={(value) => <span className="text-xs text-muted-foreground">{PLATFORM[value as Platform].label}</span>}
          />
          {SERIES.map((s) => (
            <Bar key={s} dataKey={s} fill={PLATFORM_COLOR[s]} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
