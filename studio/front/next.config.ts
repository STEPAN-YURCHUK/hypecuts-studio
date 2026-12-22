import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Дашборд открывают и как localhost, и как 127.0.0.1 — dev-сервер Next 16 иначе режет HMR и чанки
  allowedDevOrigins: ["127.0.0.1"],
  // Значок dev-режима перекрывал футер навигации
  devIndicators: false,
  // Браузер ходит за данными на тот же адрес, что и страница, — Next пересылает бэку.
  // Так дашборд работает и с телефона через туннель (там 127.0.0.1 — это сам телефон).
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${process.env.BACKEND_URL || "http://127.0.0.1:4100"}/api/v1/:path*` }]
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
