import { describe, expect, it } from 'vitest'
import { readFragment } from './useEmailLink'

// Os links dos e-mails levam o token depois do "#" (docs/email.md, 5.5; docs/admin-email.md, seção 5).
describe('readFragment', () => {
  it('reads the person and the token of the account links', () => {
    expect(readFragment('#u=0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10&t=abc_DEF-123')).toEqual({
      userId: '0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10',
      token: 'abc_DEF-123',
    })
  })

  it('reads the token alone of the unsubscribe link', () => {
    expect(readFragment('#t=abc_DEF-123')).toEqual({ userId: '', token: 'abc_DEF-123' })
  })

  it('keeps a base64url token whole, with its dashes and underscores', () => {
    expect(readFragment('#t=CfDJ8-_Ab0_-z').token).toBe('CfDJ8-_Ab0_-z')
  })

  it('has nothing when the link was cut', () => {
    expect(readFragment('')).toEqual({ userId: '', token: '' })
    expect(readFragment('#')).toEqual({ userId: '', token: '' })
    expect(readFragment('#u=1')).toEqual({ userId: '1', token: '' })
  })
})
