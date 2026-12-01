import { Check, Mic, Sparkles, Volume2 } from 'lucide-react'
import { getTranslations } from 'next-intl/server'

export async function HeroVisual() {
  const t = await getTranslations('heroVisual')

  return (
    <div className="relative mx-auto w-full max-w-[550px] lg:mr-0">
      <div className="absolute -inset-8 -z-10 rounded-full bg-[var(--accent)]/25 blur-3xl" />
      <div className="glass-card relative overflow-hidden rounded-[2rem] border border-white/80 p-4 shadow-[0_30px_90px_rgba(28,44,38,0.12)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full bg-[var(--coral)]/15 font-semibold text-[var(--coral)]">
              M
            </div>
            <div>
              <p className="text-sm font-semibold">Mira</p>
              <p className="flex items-center gap-1.5 text-xs text-[var(--ink-soft)]">
                <span className="size-1.5 rounded-full bg-emerald-500" /> {t('live')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink-soft)]">
            <Volume2 aria-hidden className="size-3.5" /> {t('interview')}
          </div>
        </div>

        <div className="space-y-4 py-6">
          <div className="max-w-[84%] rounded-2xl rounded-tl-md bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-soft)]">
            {t('question')}
          </div>
          <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-md bg-[var(--ink)] px-4 py-3 text-sm leading-relaxed text-white">
            {t('answer')}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-white/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-[var(--ink-soft)] uppercase">
              <Sparkles aria-hidden className="size-3.5 text-[var(--coral)]" /> {t('feedback')}
            </p>
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
              <Check aria-hidden className="size-3" /> 7.4
            </span>
          </div>
          <p className="text-sm leading-relaxed">
            <span className="text-[var(--ink-soft)] line-through decoration-[var(--coral)] decoration-2">
              {t('before')}
            </span>{' '}
            <span className="rounded bg-[var(--accent)]/40 px-1 font-medium">{t('after')}</span>
          </p>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[var(--accent)] px-4 py-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--ink)] text-white">
            <Mic aria-hidden className="size-4" />
          </div>
          <div className="flex h-8 flex-1 items-center gap-1" aria-hidden>
            {[10, 18, 25, 14, 29, 20, 12, 26, 16, 22, 10, 18, 13, 24, 9].map((height, index) => (
              <span
                key={index}
                className="w-1 flex-1 rounded-full bg-[var(--ink)]/65"
                style={{ height }}
              />
            ))}
          </div>
          <span className="text-xs font-semibold">{t('retry')}</span>
        </div>
      </div>
    </div>
  )
}
