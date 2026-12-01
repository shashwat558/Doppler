import { SignUp } from '@clerk/nextjs'
import { ArrowLeft } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Suspense } from 'react'

import { BrandMark } from '@/components/brand-mark'
import { Link } from '@/i18n/navigation'

export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('signUp')

  return (
    <main className="grid min-h-screen lg:grid-cols-[0.9fr_1.1fr]">
      <section className="flex flex-col px-5 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between">
          <Link href="/">
            <BrandMark />
          </Link>
          <Link
            className="flex items-center gap-2 text-sm text-[var(--ink-soft)] hover:text-[var(--ink)]"
            href="/"
          >
            <ArrowLeft aria-hidden className="size-4" /> {t('back')}
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
            {t('title')}
          </h1>
          <p className="mt-4 text-base leading-7 text-[var(--ink-soft)]">{t('body')}</p>
          <div className="mt-8 min-h-[500px]">
            <Suspense
              fallback={<div className="h-[500px] animate-pulse rounded-3xl bg-white/60" />}
            >
              <SignUp
                fallbackRedirectUrl={`/${locale}/dashboard`}
                path={`/${locale}/sign-up`}
                routing="path"
              />
            </Suspense>
          </div>
          <p className="mt-6 text-xs leading-5 text-[var(--ink-soft)]">{t('legal')}</p>
        </div>
      </section>
      <aside className="relative hidden overflow-hidden bg-[var(--ink)] p-14 text-white lg:flex lg:flex-col lg:justify-end">
        <div className="absolute top-[14%] left-[18%] size-80 rounded-full border border-white/10" />
        <div className="absolute top-[25%] left-[34%] size-64 rounded-full bg-[var(--accent)]/90 blur-[1px]" />
        <div className="relative max-w-xl">
          <p className="text-2xl leading-10 text-white/80">“{t('quote')}”</p>
          <p className="mt-5 text-sm font-semibold text-[var(--accent)]">Mira · Avela</p>
        </div>
      </aside>
    </main>
  )
}
