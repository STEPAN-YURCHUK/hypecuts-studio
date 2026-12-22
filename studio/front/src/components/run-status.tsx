import { CheckCircle2 } from "lucide-react"
import type { AgentRun } from "@/lib/api"

export function RunStatus({ status }: { status: AgentRun["status"] }) {
  if (status === "SUCCEEDED") return <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
  if (status === "RUNNING") return <span className="size-4 shrink-0 animate-pulse rounded-full bg-primary/70" />
  return (
    <span title={status} className="grid size-4 shrink-0 place-items-center rounded-full bg-red-500/20 text-[10px] font-bold text-red-300">
      !
    </span>
  )
}
