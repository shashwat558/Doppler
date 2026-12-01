import { enUS, esES, idID } from '@clerk/localizations'
import { ClerkProvider } from '@clerk/nextjs'
import { shadcn } from '@clerk/ui/themes'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'

import { ServiceWorkerRegistration } from '@/components/service-worker-registration'
import { routing, type AppLocale } from '@/i18n/routing'

import '../globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })
const clerkLocalizations = { en: enUS, es: esES, id: idID } as const

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  title: { default: 'Avela — Speak English with confidence', template: '%s · Avela' },
  description:
    'Practise real conversations, get clear feedback, and speak with more confidence every day.',
  applicationName: 'Avela',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Avela' },
  formatDetection: { telephone: false },
  openGraph: { type: 'website', siteName: 'Avela', title: 'Avela — Speak English with confidence' },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f7f5ef',
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export default async function LocaleLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)

  return (
    <html lang={locale} className={`${geist.variable} ${geistMono.variable}`}>
      <body>
        <ClerkProvider
          appearance={{
            theme: shadcn,
            variables: {
              colorPrimary: '#1c2c26',
              colorBackground: '#ffffff',
              colorForeground: '#1c2c26',
              colorMutedForeground: '#5d6a65',
              borderRadius: '0.875rem',
              fontFamily: 'var(--font-geist-sans)',
            },
          }}
          localization={clerkLocalizations[locale as AppLocale]}
          signInUrl={`/${locale}/sign-in`}
          signUpUrl={`/${locale}/sign-up`}
        >
          <NextIntlClientProvider>{children}</NextIntlClientProvider>
        </ClerkProvider>
        <ServiceWorkerRegistration />
      </body>
    </html>
  )
}
