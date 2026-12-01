import type { MetadataRoute } from 'next'

import { routing } from '@/i18n/routing'

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
  return routing.locales.flatMap((locale) =>
    ['', '/blog'].map((path) => ({
      url: `${baseUrl}/${locale}${path}`,
      changeFrequency: path ? ('weekly' as const) : ('monthly' as const),
      priority: path ? 0.7 : 1,
    })),
  )
}
