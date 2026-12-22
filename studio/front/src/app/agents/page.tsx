"use client"

import Link from "next/link"
import { BookOpen } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PageHeader } from "@/components/page-header"
import { AgentCard } from "@/components/agent-card"
import { SubscriptionCard } from "@/components/subscription-card"
import { GuardianPanel } from "@/components/guardian-panel"
import { RunsJournal } from "@/components/runs-journal"
import { useApi } from "@/hooks/use-api"
import type { AgentStats } from "@/lib/api"

export default function AgentsPage() {
  const stats = useApi<AgentStats>("/agent-runs/stats", { refreshInterval: 3000 })

  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle={
          <>
            Каждый запуск <code className="text-primary">claude -p</code> по подписке. Стоимость в журнале — условная (по прайсу API), с подписки не списывается.
          </>
        }
        actions={
          <Link href="/agents/instructions" className={buttonVariants({ variant: "outline" })}>
            <BookOpen /> Инструкции агентов
          </Link>
        }
      />
      <SubscriptionCard stats={stats.data} onProbe={() => stats.mutate()} />

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {!stats.data && [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-72" />)}
        {stats.data?.agents.map((a) => <AgentCard key={a.agent} data={a} />)}
      </div>

      <div className="mt-6">
        <GuardianPanel />
      </div>

      <RunsJournal />
    </>
  )
}
