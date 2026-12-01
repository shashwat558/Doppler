import { Show, UserButton } from '@clerk/nextjs'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { Link } from '@/i18n/navigation'

import { BrandMark } from './brand-mark'
import { LocaleSwitcher } from './locale-switcher'
import { Button } from './ui/button'

export async function SiteHeader() {
  const t = await getTranslations('nav')

  return (
    <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-10">
      <Link href="/" aria-label="Avela home">
        <BrandMark />
      </Link>
      <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
        <Link className="nav-link" href="/#how-it-works">
          {t('how')}
        </Link>
        <Link className="nav-link" href="/#scenarios">
          {t('scenarios')}
        </Link>
        <Link className="nav-link" href="/blog">
          {t('guides')}
        </Link>
      </nav>
      <div className="flex items-center gap-3 sm:gap-5">
        <LocaleSwitcher />
        <Suspense fallback={<div className="hidden h-9 w-28 rounded-full bg-white/50 sm:block" />}>
          <Show
            when="signed-in"
            fallback={
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link href="/sign-in">{t('start')}</Link>
              </Button>
            }
          >
            <div className="flex items-center gap-3">
              <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
                <Link href="/dashboard">{t('dashboard')}</Link>
              </Button>
              <UserButton />
            </div>
          </Show>
        </Suspense>
      </div>
    </header>
  )
}
