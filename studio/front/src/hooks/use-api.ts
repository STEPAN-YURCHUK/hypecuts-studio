"use client"

import useSWR, { type SWRConfiguration } from "swr"
import { fetcher } from "@/lib/api"

/** Живые данные: дашборд опрашивает локальный API раз в несколько секунд. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(path, fetcher, { refreshInterval: 5000, revalidateOnFocus: true, ...config })
}
