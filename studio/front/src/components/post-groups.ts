import type { Post } from "@/lib/api"

export type SlotGroup = { key: string; scheduledAt: string; clipId: number; clip: Post["clip"]; posts: Post[] }

/** Один клип в одном слоте = одна карточка (посты разных площадок — внутри). */
export function groupPosts(posts: Post[]): SlotGroup[] {
  const map = new Map<string, SlotGroup>()
  for (const post of posts) {
    const key = `${post.scheduledAt}|${post.clipId}`
    if (!map.has(key)) map.set(key, { key, scheduledAt: post.scheduledAt, clipId: post.clipId, clip: post.clip, posts: [] })
    map.get(key)!.posts.push(post)
  }
  return [...map.values()].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
}
