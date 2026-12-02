import { localeSchema } from '@avela/contracts'
import { ensureApplicationUser, getLearningProgressForIdentity } from '@avela/db'
import { UserButton } from '@clerk/nextjs'
import { auth, currentUser } from '@clerk/nextjs/server'
import { BookOpenCheck, ChartNoAxesColumnIncreasing, Mic, Target } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'

import { BrandMark } from '@/components/brand-mark'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

import { completeExercise } from './actions'

const scoreKeys = ['fluency', 'grammar', 'vocabulary'] as const

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: localeValue } = await params
  const locale = localeSchema.parse(localeValue)
  setRequestLocale(locale)
  await auth.protect()
  const user = await currentUser()
  if (!user) return null

  await ensureApplicationUser({
    clerkId: user.id,
    primaryEmail: user.primaryEmailAddress?.emailAddress,
    displayName: user.fullName,
    avatarUrl: user.imageUrl,
    locale,
  })
  const [t, progress] = await Promise.all([
    getTranslations('dashboard'),
    getLearningProgressForIdentity(user.id),
  ])
  const dateFormatter = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })

  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Link href="/">
          <BrandMark />
        </Link>
        <UserButton />
      </header>
      <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="section-label text-[var(--coral)]">{t('eyebrow')}</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
              {t('welcome', { name: user.firstName ?? t('learner') })}
            </h1>
            <p className="mt-4 text-lg leading-8 text-[var(--ink-soft)]">{t('body')}</p>
          </div>
          <Button asChild className="min-h-12">
            <Link href="/practice">
              <Mic /> {t('startPractice')}
            </Link>
          </Button>
        </div>

        <div className="mt-10 grid gap-3 sm:grid-cols-3">
          <StatCard
            label={t('completedSessions')}
            value={progress?.totals.completedSessions ?? 0}
          />
          <StatCard label={t('practiceDays')} value={progress?.totals.practiceDays ?? 0} />
          <StatCard
            label={t('todayPractice')}
            value={
              (progress?.usage.sessionsStarted ?? 0) > 0 ? t('usedToday') : t('availableToday')
            }
          />
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
          <section
            className="rounded-3xl border bg-white p-6 sm:p-7"
            aria-labelledby="history-title"
          >
            <div className="flex items-center gap-3">
              <ChartNoAxesColumnIncreasing className="size-6 text-[var(--focus)]" />
              <div>
                <h2 id="history-title" className="text-xl font-semibold">
                  {t('historyTitle')}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">{t('historyBody')}</p>
              </div>
            </div>
            {progress?.recentSessions.length ? (
              <div className="mt-6 space-y-5">
                {progress.recentSessions.map((session) => (
                  <article
                    key={session.sessionId}
                    className="border-t pt-5 first:border-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="font-semibold">{t(`scenarios.${session.scenario}`)}</h3>
                      <time className="text-xs font-medium text-[var(--ink-soft)]">
                        {session.endedAt ? dateFormatter.format(session.endedAt) : ''}
                      </time>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      {scoreKeys.map((key) => (
                        <ScoreBar key={key} label={t(key)} value={session[key] ?? 0} />
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState>{t('historyEmpty')}</EmptyState>
            )}
          </section>

          <section className="rounded-3xl border bg-white p-6 sm:p-7" aria-labelledby="weak-title">
            <div className="flex items-center gap-3">
              <Target className="size-6 text-[var(--coral)]" />
              <div>
                <h2 id="weak-title" className="text-xl font-semibold">
                  {t('weakTitle')}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">{t('weakBody')}</p>
              </div>
            </div>
            {progress?.weakSpots.length ? (
              <ol className="mt-6 space-y-3">
                {progress.weakSpots.map((spot) => (
                  <li
                    key={spot.category}
                    className="flex items-center justify-between rounded-2xl bg-[var(--surface)] px-4 py-3"
                  >
                    <span className="text-sm font-semibold">
                      {t(`categories.${spot.category}`)}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold">
                      {t('turnCount', { count: spot.affectedTurns })}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState>{t('weakEmpty')}</EmptyState>
            )}
          </section>
        </div>

        <section
          className="mt-6 rounded-3xl border bg-[var(--ink)] p-6 text-white sm:p-8"
          aria-labelledby="exercise-title"
        >
          <div className="flex items-center gap-3">
            <BookOpenCheck className="size-6 text-[var(--accent)]" />
            <div>
              <h2 id="exercise-title" className="text-xl font-semibold">
                {t('exercisesTitle')}
              </h2>
              <p className="mt-1 text-sm text-white/70">{t('exercisesBody')}</p>
            </div>
          </div>
          {progress?.exercises.length ? (
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              {progress.exercises.map((exercise) => (
                <article key={exercise.id} className="rounded-2xl bg-white/10 p-5">
                  <span className="text-xs font-bold tracking-wider text-[var(--accent)] uppercase">
                    {t(`categories.${exercise.category}`)}
                  </span>
                  <p className="mt-3 text-xs text-white/60">{t('youSaid')}</p>
                  <p className="mt-1 text-sm line-through opacity-70">{exercise.sourceText}</p>
                  <p className="mt-3 text-xs text-white/60">{t('practiceThis')}</p>
                  <p className="mt-1 leading-7 font-semibold">{exercise.targetText}</p>
                  <form action={completeExercise} className="mt-5">
                    <input type="hidden" name="exerciseId" value={exercise.id} />
                    <input type="hidden" name="locale" value={locale} />
                    <Button type="submit" variant="outline" className="bg-white text-[var(--ink)]">
                      <BookOpenCheck /> {t('markComplete')}
                    </Button>
                  </form>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-6 rounded-2xl bg-white/10 p-5 text-sm text-white/70">
              {t('exercisesEmpty')}
            </p>
          )}
        </section>
      </section>
    </main>
  )
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border bg-white px-5 py-4">
      <span className="text-xs font-bold tracking-wider text-[var(--ink-soft)] uppercase">
        {label}
      </span>
      <span className="mt-2 block text-2xl font-semibold">{value}</span>
    </div>
  )
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-semibold">
        <span>{label}</span>
        <span>{value}/9</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface)]">
        <div
          className="h-full rounded-full bg-[var(--focus)]"
          style={{ width: `${Math.max(0, Math.min(100, (value / 9) * 100))}%` }}
        />
      </div>
    </div>
  )
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 rounded-2xl bg-[var(--surface)] p-5 text-sm leading-6 text-[var(--ink-soft)]">
      {children}
    </p>
  )
}
