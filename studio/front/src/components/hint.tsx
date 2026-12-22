"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/**
 * Подсказка при наведении на значок/плашку. Оборачивает в span, поэтому годится для любых детей
 * (в т.ч. компонентов без ref). `content` — строка или разметка; строки с \n — абзацами.
 */
export function Hint({
  content,
  children,
  side = "top",
  className,
}: {
  content: React.ReactNode
  children: React.ReactNode
  side?: "top" | "bottom" | "left" | "right"
  className?: string
}) {
  if (!content) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={cn("inline-flex cursor-help", className)} />}>{children}</TooltipTrigger>
      <TooltipContent side={side} className="block max-w-80 text-left text-[12px] leading-snug">
        {typeof content === "string"
          ? content.split("\n").map((line, i) => (
              <p key={i} className={i ? "mt-1" : ""}>
                {line}
              </p>
            ))
          : content}
      </TooltipContent>
    </Tooltip>
  )
}
