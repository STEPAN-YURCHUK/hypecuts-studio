"use client"

import { Area, AreaChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

type Minute = { minute: number; count: number; samples: string[] }

const hm = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`

/**
 * Активность чата VOD по минутам — одна серия (легенда не нужна, название — в заголовке карточки).
 * Полосы — окна, которые Scout уже взял.
 */
export function ChatChart({ chat, windows }: { chat: Minute[]; windows: { start: number; length: number; label: string }[] }) {
  if (!chat.length) return <div className="grid h-28 place-items-center text-xs text-muted-foreground">чат не сканирован</div>
  return (
    <div className="h-28 w-full">
      <ResponsiveContainer>
        <AreaChart data={chat} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="chatFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="minute"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={hm}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            minTickGap={40}
          />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={32} />
          {windows.map((w) => (
            <ReferenceArea
              key={w.label + w.start}
              x1={w.start / 60}
              x2={(w.start + w.length) / 60}
              fill="var(--chart-2)"
              fillOpacity={0.25}
              stroke="var(--chart-2)"
              strokeOpacity={0.6}
              ifOverflow="extendDomain"
            />
          ))}
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const m = payload[0].payload as Minute
              return (
                <div className="max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                  <div className="font-mono text-muted-foreground">{hm(m.minute)}</div>
                  <div className="font-semibold">{m.count} сообщ./мин</div>
                  {m.samples?.length > 0 && <div className="mt-1 text-muted-foreground">{m.samples.slice(0, 4).map((s) => `«${s}»`).join(" ")}</div>}
                </div>
              )
            }}
          />
          <Area type="monotone" dataKey="count" stroke="var(--primary)" strokeWidth={2} fill="url(#chatFill)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
