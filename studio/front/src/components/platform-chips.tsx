import { Hint } from "@/components/hint"
import { HINT } from "@/lib/hints"
import { cn } from "@/lib/utils"
import { PLATFORM, POST_STATUS } from "@/lib/format"
import type { Post } from "@/lib/api"

/** Площадки поста; приглушённая — отменена/ошибка, точка — статус. */
export function PlatformChips({ posts }: { posts: Post[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {posts.map((post) => (
        <Hint key={post.id} content={chipHint(post)}>
          <a
            href={post.url || undefined}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset",
              PLATFORM[post.platform].className,
              ["CANCELLED", "FAILED"].includes(post.status) && "opacity-40 line-through",
              !post.url && "pointer-events-none",
            )}
          >
            {PLATFORM[post.platform].short}
            {post.status === "POSTED" && <span className="size-1.5 rounded-full bg-emerald-400" />}
            {post.status === "FAILED" && <span className="size-1.5 rounded-full bg-red-400" />}
          </a>
        </Hint>
      ))}
    </div>
  )
}

function chipHint(post: Post) {
  const error = post.lastError && post.status !== "POSTED" ? `\nОшибка: ${post.lastError}` : ""
  return `${PLATFORM[post.platform].label}: ${POST_STATUS[post.status].label.toLowerCase()}.\n${HINT.POST_STATUS[post.status] || ""}${error}`
}

/** Сабмит в Content Rewards по каждой площадке (только посты кампаний). */
const CR_STATE: Record<string, { icon: string; text: string; className: string }> = {
  WAIT: { icon: "", text: "после выхода", className: "text-muted-foreground" },
  SENDING: { icon: "⏳", text: "отправляется", className: "text-amber-300" },
  SUBMITTED: { icon: "✓", text: "отправлено", className: "text-emerald-300" },
  MISSED: { icon: "⏰", text: "пропущено", className: "text-red-300" },
  FAILED: { icon: "✕", text: "ошибка", className: "text-red-300" },
}

function crState(p: Post) {
  if (p.crSubmitStatus === "PENDING") return p.status === "POSTED" ? "SENDING" : "WAIT"
  return p.crSubmitStatus
}

export function CrLine({ posts }: { posts: Post[] }) {
  const cr = posts.filter((p) => p.crSubmitStatus !== "NOT_REQUIRED" && p.status !== "CANCELLED")
  if (!cr.length) return null
  const states = cr.map(crState)
  // Все площадки в одном состоянии — одной подписью, иначе по каждой
  const same = states.every((s) => s === states[0])
  return (
    <Hint
      className="mt-1"
      content={
        <>
          {HINT.CR.split("\n").map((line, i) => (
            <p key={i} className={i ? "mt-1" : ""}>
              {line}
            </p>
          ))}
          <div className="mt-1.5 grid gap-1 border-t border-background/20 pt-1.5">
            {cr.map((p) => (
              <p key={p.id}>
                <b>{PLATFORM[p.platform].label}:</b> {HINT.CR_STATE[crState(p)]}
                {p.lastError && crState(p) !== "SUBMITTED" ? ` (${p.lastError})` : ""}
              </p>
            ))}
          </div>
        </>
      }
    >
    <div className="flex flex-wrap items-center gap-x-1.5 text-[10px]">
      <span className="rounded bg-primary/15 px-1 font-bold text-primary">CR</span>
      {same ? (
        <span className={CR_STATE[states[0]].className}>
          {CR_STATE[states[0]].icon} {CR_STATE[states[0]].text}
        </span>
      ) : (
        cr.map((p) => (
          <span key={p.id} className={CR_STATE[crState(p)].className}>
            {PLATFORM[p.platform].short} {CR_STATE[crState(p)].icon || "…"}
          </span>
        ))
      )}
    </div>
    </Hint>
  )
}
