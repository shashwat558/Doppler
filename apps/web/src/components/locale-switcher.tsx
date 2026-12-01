'use client'

import { Languages } from 'lucide-react'
import { useLocale } from 'next-intl'
import { useTransition } from 'react'

import { usePathname, useRouter } from '@/i18n/navigation'
import type { AppLocale } from '@/i18n/routing'

const labels: Record<AppLocale, string> = {
  en: 'English',
  es: 'Español',
  id: 'Indonesia',
}

export function LocaleSwitcher() {
  const locale = useLocale() as AppLocale
  const pathname = usePathname()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <label className="relative flex items-center gap-2 text-sm text-[var(--ink-soft)]">
      <Languages aria-hidden className="size-4" />
      <span className="sr-only">Language</span>
      <select
        aria-label="Language"
        className="cursor-pointer appearance-none bg-transparent pr-4 outline-none"
        disabled={pending}
        value={locale}
        onChange={(event) => {
          const nextLocale = event.target.value as AppLocale
          startTransition(() => router.replace(pathname, { locale: nextLocale }))
        }}
      >
        {Object.entries(labels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-0 text-[10px]">
        ⌄
      </span>
    </label>
  )
}
