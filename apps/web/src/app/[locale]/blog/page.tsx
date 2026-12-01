import { ArrowRight } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'

import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'

export default async function BlogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('blog')

  return (
    <main>
      <SiteHeader />
      <section className="mx-auto max-w-7xl px-5 pt-20 pb-24 sm:px-8 lg:px-10">
        <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
        <h1 className="mt-4 max-w-3xl text-5xl font-semibold tracking-[-0.05em] text-balance sm:text-6xl">
          {t('title')}
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-[var(--ink-soft)]">{t('body')}</p>
        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <article className="rounded-3xl border bg-white p-7" key={item}>
              <span className="text-xs font-semibold tracking-[0.12em] text-[var(--coral)] uppercase">
                {t(`article${item}Label`)}
              </span>
              <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em]">
                {t(`article${item}Title`)}
              </h2>
              <p className="mt-3 text-sm leading-6 text-[var(--ink-soft)]">
                {t(`article${item}Body`)}
              </p>
              <span className="mt-7 flex items-center gap-2 text-sm font-semibold text-[var(--ink-soft)]">
                {t('soon')} <ArrowRight className="size-4" />
              </span>
            </article>
          ))}
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}
