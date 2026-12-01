'use client'

import { useTranslations } from 'next-intl'
import { useEffect } from 'react'

import { Button } from '@/components/ui/button'

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations('error')
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main className="grid min-h-screen place-items-center px-5 text-center">
      <div>
        <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
        <h1 className="mt-4 text-4xl font-semibold">{t('title')}</h1>
        <p className="mt-4 text-[var(--ink-soft)]">{t('body')}</p>
        <Button className="mt-7" onClick={reset}>
          {t('retry')}
        </Button>
      </div>
    </main>
  )
}
