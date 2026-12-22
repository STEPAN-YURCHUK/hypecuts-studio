"use client"

import { useEffect, useState } from "react"

/**
 * «Сейчас», обновляемое раз в `stepMs` и округлённое до шага — чтобы рендер был чистым
 * (React Compiler запрещает Date.now() в рендере), а ключи запросов не менялись каждую секунду.
 */
export function useNow(stepMs = 60_000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / stepMs) * stepMs)
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / stepMs) * stepMs), stepMs)
    return () => clearInterval(t)
  }, [stepMs])
  return now
}
