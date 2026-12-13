import { describe, expect, it } from 'vitest'
import { accountEmailsNote, preferenceToast, relationshipHint, unsubscribeView } from './emailPreferences'

const base = { hasToken: true, pending: false, done: false, failed: false }

// docs/admin-email.md, seção 5: a tela do link do e-mail e a escolha no menu da conta.
describe('unsubscribeView', () => {
  it('asks first, never unsubscribes on opening the link', () => {
    expect(unsubscribeView(base)).toBe('ask')
  })

  it('has nothing to ask when the link came without a token', () => {
    expect(unsubscribeView({ ...base, hasToken: false })).toBe('invalid')
  })

  it('says the link is no good when the API refuses the token', () => {
    expect(unsubscribeView({ ...base, failed: true, errorCode: 'InvalidLink' })).toBe('invalid')
  })

  it('shows the saving state while the request runs', () => {
    expect(unsubscribeView({ ...base, pending: true })).toBe('saving')
  })

  it('confirms when it is done', () => {
    expect(unsubscribeView({ ...base, done: true })).toBe('done')
  })

  it('lets the person try again on a network or server error', () => {
    expect(unsubscribeView({ ...base, failed: true })).toBe('failed')
    expect(unsubscribeView({ ...base, failed: true, errorCode: 'Other' })).toBe('failed')
  })

  it('keeps the confirmation even after the hash left the address bar', () => {
    // O token sai da barra de endereço, mas o estado "feito" não depende dele.
    expect(unsubscribeView({ ...base, hasToken: false, done: true })).toBe('done')
  })
})

describe('copy', () => {
  it('says the account emails keep coming', () => {
    expect(accountEmailsNote).toContain('continuam chegando')
    expect(accountEmailsNote).toContain('senha nova')
  })

  it('does not call it advertising or promise a consent that was not asked', () => {
    expect(relationshipHint).not.toMatch(/propaganda|promo|aceitou/i)
  })

  it('tells what changed in the toast', () => {
    expect(preferenceToast(false).title).toBe('Você não vai mais receber')
    expect(preferenceToast(false).description).toContain('e-mails da conta continuam')
    expect(preferenceToast(true).title).toBe('Você volta a receber')
  })
})
