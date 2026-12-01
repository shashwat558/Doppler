import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'
import { PracticeRoom } from './practice-room'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderRoom() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PracticeRoom />
    </NextIntlClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('practice room setup', () => {
  it('shows all scenarios and requests a custom topic', () => {
    renderRoom()
    expect(screen.getByText('Job interview')).toBeInTheDocument()
    expect(screen.getByText('Work meeting')).toBeInTheDocument()

    fireEvent.click(screen.getByText('My own topic'))
    expect(screen.getByLabelText('Your topic')).toBeInTheDocument()
  })

  it('explains how to recover when microphone permission fails', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    renderRoom()

    fireEvent.click(screen.getByRole('button', { name: 'Allow microphone and begin' }))

    await waitFor(() =>
      expect(
        screen.getByText(
          'We could not access your microphone. Check your browser permission and try again.',
        ),
      ).toBeInTheDocument(),
    )
  })
})
