import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Button } from './button'

describe('Button', () => {
  it('renders an accessible button and supports disabled state', () => {
    render(<Button disabled>Start practice</Button>)
    expect(screen.getByRole('button', { name: 'Start practice' })).toBeDisabled()
  })
})
