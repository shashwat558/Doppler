import { auth } from '@clerk/nextjs/server'
import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'

import { PracticeRoom } from '@/components/practice/practice-room'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('practice')
  return { title: t('metaTitle'), description: t('metaDescription'), robots: { index: false } }
}

export default async function PracticePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  await auth.protect()
  return <PracticeRoom />
}
