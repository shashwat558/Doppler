import { UserButton } from '@clerk/nextjs'
import { auth, currentUser } from '@clerk/nextjs/server'
import { Mic, Sparkles } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'

import { BrandMark } from '@/components/brand-mark'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  await auth.protect()
  const user = await currentUser()
  const t = await getTranslations('dashboard')

  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Link href="/">
          <BrandMark />
        </Link>
        <UserButton />
      </header>
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <div className="max-w-2xl">
          <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
            {t('welcome', { name: user?.firstName ?? t('learner') })}
          </h1>
          <p className="mt-5 text-lg leading-8 text-[var(--ink-soft)]">{t('body')}</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          <div className="rounded-3xl border bg-white p-7">
            <Mic className="size-6 text-[var(--coral)]" />
            <h2 className="mt-6 text-xl font-semibold">{t('practiceTitle')}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">{t('practiceBody')}</p>
            <Button asChild className="mt-6">
              <Link href="/practice">
                <Mic /> {t('startPractice')}
              </Link>
            </Button>
          </div>
          <div className="rounded-3xl border bg-white p-7">
            <Sparkles className="size-6 text-[var(--focus)]" />
            <h2 className="mt-6 text-xl font-semibold">{t('planTitle')}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">{t('planBody')}</p>
            <span className="mt-6 inline-block rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold">
              {t('coming')}
            </span>
          </div>
        </div>
      </section>
    </main>
  )
}
