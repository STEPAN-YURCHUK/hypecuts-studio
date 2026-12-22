import { Suspense } from "react"
import type { Metadata } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import localFont from "next/font/local"
import { AppNav } from "@/components/app-nav"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import "./globals.css"

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "cyrillic"] })
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] })
// Шрифт бренда — тот же, что в шаблонах клипов (_work/fonts)
const interDisplay = localFont({
  variable: "--font-inter-display",
  src: [
    { path: "../fonts/InterDisplay-Bold.otf", weight: "700" },
    { path: "../fonts/InterDisplay-Black.otf", weight: "900" },
  ],
})

export const metadata: Metadata = {
  title: "HypeCuts Studio",
  description: "Агенты, модерация и расписание нарезок HypeCuts",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`dark ${geistSans.variable} ${geistMono.variable} ${interDisplay.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans lg:flex-row">
        <TooltipProvider delay={150}>
          {/* Меню читает текущий путь — на динамических страницах (/designs/[id]) это возможно только внутри Suspense */}
          <Suspense fallback={<div className="lg:w-60" />}>
            <AppNav />
          </Suspense>
          <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-7">
            {/* Данные живые (время, опрос API) — рендерим на клиенте при визите, а не в пререндере */}
            <Suspense fallback={<div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />}>{children}</Suspense>
          </main>
        </TooltipProvider>
        <Toaster theme="dark" position="bottom-right" richColors />
      </body>
    </html>
  )
}
