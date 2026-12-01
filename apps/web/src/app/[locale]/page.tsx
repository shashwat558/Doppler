import {
  ArrowRight,
  BookOpenCheck,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  MessageCircleMore,
  Repeat2,
  UsersRound,
} from 'lucide-react'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'

import { HeroVisual } from '@/components/landing/hero-visual'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'meta' })
  return { title: t('title'), description: t('description') }
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('home')

  const steps = [
    { icon: MessageCircleMore, number: '01', title: t('step1Title'), body: t('step1Body') },
    { icon: BookOpenCheck, number: '02', title: t('step2Title'), body: t('step2Body') },
    { icon: Repeat2, number: '03', title: t('step3Title'), body: t('step3Body') },
    { icon: ChartNoAxesCombined, number: '04', title: t('step4Title'), body: t('step4Body') },
  ]

  const scenarios = [
    {
      icon: BriefcaseBusiness,
      title: t('scenarioInterview'),
      label: t('scenarioInterviewLabel'),
      color: 'bg-[#dce8ff]',
    },
    {
      icon: UsersRound,
      title: t('scenarioMeeting'),
      label: t('scenarioMeetingLabel'),
      color: 'bg-[#ffe3dc]',
    },
    {
      icon: MessageCircleMore,
      title: t('scenarioDaily'),
      label: t('scenarioDailyLabel'),
      color: 'bg-[#e4f1d8]',
    },
  ]

  return (
    <main className="overflow-hidden">
      <div className="hero-grid relative">
        <SiteHeader />
        <section className="mx-auto grid min-h-[720px] max-w-7xl items-center gap-14 px-5 pt-12 pb-24 sm:px-8 lg:grid-cols-[1fr_0.92fr] lg:px-10 lg:pt-8">
          <div className="max-w-2xl">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] shadow-sm backdrop-blur">
              <span className="size-1.5 rounded-full bg-[var(--coral)]" /> {t('eyebrow')}
            </div>
            <h1 className="max-w-[780px] text-5xl leading-[0.98] font-semibold tracking-[-0.055em] text-balance text-[var(--ink)] sm:text-6xl lg:text-[5rem]">
              {t('titleStart')}{' '}
              <span className="font-serif text-[var(--coral)] italic">{t('titleAccent')}</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-pretty text-[var(--ink-soft)] sm:text-xl">
              {t('subtitle')}
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" variant="accent">
                <Link href="/sign-in">
                  {t('primaryCta')} <ArrowRight aria-hidden className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/#how-it-works">{t('secondaryCta')}</Link>
              </Button>
            </div>
            <p className="mt-4 text-sm text-[var(--ink-soft)]">{t('ctaNote')}</p>
          </div>
          <HeroVisual />
        </section>
      </div>

      <section id="how-it-works" className="bg-[var(--ink)] py-24 text-white sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="max-w-2xl">
            <p className="section-label text-[var(--accent)]">{t('methodEyebrow')}</p>
            <h2 className="mt-4 text-4xl font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
              {t('methodTitle')}
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/65">{t('methodBody')}</p>
          </div>
          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, number, title, body }) => (
              <article
                key={number}
                className="min-h-64 bg-[var(--ink)] p-7 transition-colors hover:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-2xl bg-white/10 text-[var(--accent)]">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-white/35">{number}</span>
                </div>
                <h3 className="mt-8 text-xl font-semibold">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-white/55">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="scenarios" className="py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="section-label text-[var(--coral)]">{t('scenariosEyebrow')}</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
                {t('scenariosTitle')}
              </h2>
            </div>
            <p className="max-w-sm text-base leading-7 text-[var(--ink-soft)]">
              {t('scenariosBody')}
            </p>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {scenarios.map(({ icon: Icon, title, label, color }) => (
              <article
                key={title}
                className="group rounded-3xl border border-[var(--line)] bg-white p-3 shadow-[0_12px_40px_rgba(28,44,38,0.05)]"
              >
                <div
                  className={`flex aspect-[4/3] items-center justify-center rounded-[1.25rem] ${color}`}
                >
                  <div className="grid size-20 place-items-center rounded-full bg-white/70 shadow-sm backdrop-blur transition-transform group-hover:scale-105">
                    <Icon aria-hidden className="size-8" />
                  </div>
                </div>
                <div className="flex items-center justify-between px-3 pt-5 pb-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.12em] text-[var(--ink-soft)] uppercase">
                      {label}
                    </p>
                    <h3 className="mt-1 text-xl font-semibold">{title}</h3>
                  </div>
                  <ArrowRight
                    aria-hidden
                    className="size-5 text-[var(--ink-soft)] transition-transform group-hover:translate-x-1"
                  />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-24 sm:px-8 sm:pb-28 lg:px-10">
        <div className="relative overflow-hidden rounded-[2.25rem] bg-[var(--accent)] px-6 py-16 text-center sm:px-12 sm:py-20">
          <div className="absolute top-8 left-10 size-20 rounded-full border border-[var(--ink)]/10" />
          <div className="absolute right-12 bottom-6 size-28 rounded-full border border-[var(--ink)]/10" />
          <h2 className="relative mx-auto max-w-3xl text-4xl font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
            {t('finalTitle')}
          </h2>
          <p className="relative mx-auto mt-5 max-w-xl text-lg leading-8 text-[var(--ink-soft)]">
            {t('finalBody')}
          </p>
          <Button asChild className="relative mt-8" size="lg">
            <Link href="/sign-in">
              {t('primaryCta')} <ArrowRight aria-hidden className="size-4" />
            </Link>
          </Button>
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}
