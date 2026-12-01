import { getTranslations } from 'next-intl/server'

import { Link } from '@/i18n/navigation'

import { BrandMark } from './brand-mark'

export async function SiteFooter() {
  const t = await getTranslations('footer')

  return (
    <footer className="border-t border-[var(--line)] bg-white/50">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-10">
        <div>
          <BrandMark />
          <p className="mt-3 max-w-sm text-sm text-[var(--ink-soft)]">{t('tagline')}</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-[var(--ink-soft)]">
          <Link href="/blog">{t('guides')}</Link>
          <span>{t('privacy')}</span>
          <span>{t('terms')}</span>
        </div>
      </div>
    </footer>
  )
}
