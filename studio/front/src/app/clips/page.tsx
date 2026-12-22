"use client"

import { useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ClipCard } from "@/components/clip-card"
import { PageHeader } from "@/components/page-header"
import { NewCandidateDialog } from "@/components/new-candidate-dialog"
import { CampaignClipDialog } from "@/components/campaign-clip-dialog"
import { useApi } from "@/hooks/use-api"
import type { Clip, ClipStatus, Paged } from "@/lib/api"

// sort: new — новые сверху, schedule — ближайший выход сверху, posted — последние вышедшие сверху
const FILTERS: { key: string; label: string; statuses: ClipStatus[] | null; sort?: "schedule" | "posted" }[] = [
  { key: "review", label: "На модерации", statuses: ["IN_REVIEW"] },
  { key: "work", label: "В работе", statuses: ["FOUND", "RENDERED", "REJECTED"] },
  { key: "approved", label: "Одобрены", statuses: ["APPROVED", "SCHEDULED"], sort: "schedule" },
  { key: "posted", label: "Вышли", statuses: ["POSTED", "MEASURED"], sort: "posted" },
  { key: "trash", label: "Отброшены", statuses: ["DISCARDED", "FAILED"] },
  { key: "all", label: "Все", statuses: null },
]

export default function ClipsPage() {
  const [filter, setFilter] = useState("review")
  const current = FILTERS.find((f) => f.key === filter)!
  const query = `/clips?limit=60${current.statuses ? `&status=${current.statuses.join(",")}` : ""}${current.sort ? `&sort=${current.sort}` : ""}`
  const { data, mutate, isLoading } = useApi<Paged<Clip>>(query)
  const review = useApi<Paged<Clip>>("/clips?status=IN_REVIEW&limit=1")

  return (
    <>
      <PageHeader
        title="Клипы"
        subtitle="Здесь клипы проходят твою модерацию: ✅ — в расписание, ❌ — Editor переделает по комментарию, ✏️ — поправить хук или подпись. Новые клипы делают агенты сами; кнопки справа — если нужно вручную."
        actions={
          <>
            <CampaignClipDialog onCreated={() => { setFilter("work"); mutate() }} />
            <NewCandidateDialog onCreated={() => { setFilter("work"); mutate() }} />
          </>
        }
      />
      <Tabs value={filter} onValueChange={(v) => setFilter(String(v))} className="mb-5 min-w-0">
        <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none]">
          {FILTERS.map((f) => (
            <TabsTrigger key={f.key} value={f.key} className="shrink-0">
              {f.label}
              {f.key === "review" && review.data?.total ? (
                <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{review.data.total}</span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isLoading && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Skeleton className="h-[356px]" />
          <Skeleton className="h-[356px]" />
        </div>
      )}
      {data && !data.items.length && (
        <div className="rounded-xl border border-dashed border-border px-6 py-16 text-center text-sm text-muted-foreground">
          Здесь пусто. {filter === "review" ? "Новые клипы появятся, когда Editor их отрендерит." : ""}
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {data?.items.map((clip) => (
          <ClipCard
            key={clip.id}
            clip={clip}
            onChange={() => {
              mutate()
              review.mutate()
            }}
          />
        ))}
      </div>
    </>
  )
}
