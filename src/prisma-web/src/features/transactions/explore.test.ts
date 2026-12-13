import { describe, expect, it } from 'vitest'
import type { CategoryNode } from '@/features/categories/queries'
import {
  applyFilters,
  breakdown,
  byPlace,
  categoryLookup,
  compareMonths,
  comparisonText,
  signedCents,
  splitBills,
  totalOf,
  type Explorable,
  type Filters,
} from './explore'

const sub = (id: string, name: string) => ({ id, name, icon: 'shopping-cart', color: null })
const categories = [
  { id: 'food', name: 'Alimentação', icon: 'utensils', color: '#f59e0b', type: 'Expense', subcategories: [sub('market', 'Mercado')] },
  { id: 'home', name: 'Moradia', icon: 'house', color: '#8b5cf6', type: 'Expense', subcategories: [] },
] as unknown as CategoryNode[]
const lookup = categoryLookup(categories)

let next = 0
const entry = (over: Partial<Explorable>): Explorable => ({
  id: String(++next),
  type: 'Expense',
  amountCents: 10_000,
  description: '',
  categoryId: null,
  accountId: 'bank',
  purchaseDate: '2026-12-04',
  settlementDate: '2026-12-04',
  payoutKind: null,
  ...over,
})
const none: Filters = { accountId: null, search: '', category: null, sub: null }

describe('signedCents and totalOf', () => {
  it('subtracts refunds from the expenses', () => {
    expect(totalOf([entry({ amountCents: 10_000 }), entry({ type: 'Refund', amountCents: 3_000 })])).toBe(7_000)
    expect(signedCents(entry({ type: 'Income', amountCents: 500 }))).toBe(500)
  })
})

describe('breakdown', () => {
  it('adds subcategories into the root and keeps what has no category apart', () => {
    const list = [
      entry({ categoryId: 'market', amountCents: 6_000 }),
      entry({ categoryId: 'food', amountCents: 1_000 }),
      entry({ categoryId: 'home', amountCents: 9_000 }),
      entry({ amountCents: 500 }),
    ]
    const { slices } = breakdown(list, lookup, null)
    expect(slices.map((s) => [s.key, s.totalCents, s.count])).toEqual([
      ['home', 9_000, 1],
      ['food', 7_000, 2],
      ['sem', 500, 1],
    ])
  })

  it('hides a category that the refunds zeroed and reports how much went with it', () => {
    const list = [entry({ categoryId: 'home' }), entry({ categoryId: 'food', type: 'Refund', amountCents: 2_000 })]
    const result = breakdown(list, lookup, null)
    expect(result.slices.map((s) => s.key)).toEqual(['home'])
    expect(result.hiddenRefundCents).toBe(2_000)
  })

  it('splits one root into subcategories, with the root itself as "Geral"', () => {
    const list = [entry({ categoryId: 'market', amountCents: 6_000 }), entry({ categoryId: 'food', amountCents: 1_000 }), entry({ categoryId: 'home' })]
    expect(breakdown(list, lookup, 'food').slices.map((s) => [s.name, s.totalCents])).toEqual([
      ['Mercado', 6_000],
      ['Geral', 1_000],
    ])
  })

  it('puts payouts in their own slice, whatever category they have', () => {
    const list = [entry({ type: 'Income', payoutKind: 'Dividend', categoryId: 'home' }), entry({ type: 'Income', payoutKind: 'FundIncome' })]
    expect(breakdown(list, lookup, null).slices.map((s) => [s.key, s.name, s.totalCents])).toEqual([['proventos', 'Proventos', 20_000]])
    expect(breakdown(list, lookup, 'proventos').slices.map((s) => s.name)).toEqual(['Dividendos', 'Rendimentos'])
  })
})

describe('applyFilters', () => {
  const list = [
    entry({ description: 'Mercado Central', categoryId: 'market', accountId: 'card' }),
    entry({ description: 'Aluguel', categoryId: 'home' }),
    entry({ description: 'Pão', categoryId: 'food' }),
  ]
  const names = (filters: Partial<Filters>) => applyFilters(list, lookup, { ...none, ...filters }).map((t) => t.description)

  it('searches description, category and subcategory without accents or case', () => {
    expect(names({ search: 'PAO' })).toEqual(['Pão'])
    expect(names({ search: 'alimentacao' })).toEqual(['Mercado Central', 'Pão'])
    expect(names({ search: 'mercado' })).toEqual(['Mercado Central'])
  })

  it('filters by account, root category and subcategory', () => {
    expect(names({ accountId: 'card' })).toEqual(['Mercado Central'])
    expect(names({ category: 'food' })).toEqual(['Mercado Central', 'Pão'])
    expect(names({ category: 'food', sub: 'food*' })).toEqual(['Pão'])
  })
})

describe('compareMonths', () => {
  const current = [entry({ amountCents: 15_000, settlementDate: '2026-12-04' }), entry({ amountCents: 5_000, settlementDate: '2026-12-28' })]
  const previous = [entry({ amountCents: 10_000, settlementDate: '2026-11-05' }), entry({ amountCents: 90_000, settlementDate: '2026-11-20' })]

  it('compares the same stretch of both months while the month is running', () => {
    expect(compareMonths(current, previous, '2026-12', '2026-12-13')).toEqual({
      kind: 'partial',
      day: 13,
      changeCents: 5_000,
      laterCents: 5_000,
      hasPrevious: true,
    })
  })

  it('compares whole months once the month is over, and on its last day', () => {
    const full = { kind: 'full', changeCents: -80_000, hasPrevious: true }
    expect(compareMonths(current, previous, '2026-12', '2027-01-02')).toEqual(full)
    expect(compareMonths(current, previous, '2026-12', '2026-12-31')).toEqual(full)
  })

  it('does not compare a future month', () => {
    expect(compareMonths(current, previous, '2027-01', '2026-12-13')).toEqual({ kind: 'future' })
  })

  it('says when there is nothing to compare with', () => {
    expect(compareMonths(current, [], '2026-12', '2027-01-02')).toMatchObject({ hasPrevious: false })
  })
})

describe('comparisonText', () => {
  it('says the same period and what is still to come', () => {
    expect(comparisonText({ kind: 'partial', day: 13, changeCents: 5_000, laterCents: 5_000, hasPrevious: true }, 'novembro')).toEqual({
      text: 'Até o dia 13: R$\u00a050,00 a mais que em novembro, no mesmo período.',
      later: 'Mais R$\u00a050,00 previstos para depois de hoje.',
    })
  })

  it('compares whole months in plain words', () => {
    expect(comparisonText({ kind: 'full', changeCents: -80_000, hasPrevious: true }, 'novembro').text).toBe('R$\u00a0800,00 a menos que em novembro.')
    expect(comparisonText({ kind: 'full', changeCents: 0, hasPrevious: true }, 'novembro').text).toBe('Igual a novembro.')
    expect(comparisonText({ kind: 'full', changeCents: 10, hasPrevious: false }, 'novembro').text).toBe('Nada em novembro para comparar.')
  })
})

describe('byPlace', () => {
  it('groups by description ignoring case and accents, largest first, refunds subtracting', () => {
    const list = [
      entry({ description: 'Mercado Central', amountCents: 4_000 }),
      entry({ description: 'mercado central ', amountCents: 6_000 }),
      entry({ description: 'Mercado Central', type: 'Refund', amountCents: 1_000 }),
      entry({ description: 'Aluguel', amountCents: 20_000 }),
    ]
    expect(byPlace(list, lookup).map((p) => [p.name, p.totalCents, p.items.length])).toEqual([
      ['Aluguel', 20_000, 1],
      ['Mercado Central', 9_000, 3],
    ])
  })

  it('names a payout without description by its asset', () => {
    const payout = entry({ type: 'Income', payoutKind: 'FundIncome', assetSymbol: 'HGLG11' })
    expect(byPlace([payout], lookup)[0].name).toBe('HGLG11')
  })

  it('falls back to the category name when there is no description', () => {
    expect(byPlace([entry({ categoryId: 'home' })], lookup)[0].name).toBe('Moradia')
  })
})

describe('splitBills', () => {
  it('gathers the card purchases of the day into one bill per card and leaves the rest', () => {
    const list = [
      entry({ accountId: 'card', amountCents: 1_000 }),
      entry({ accountId: 'bank' }),
      entry({ accountId: 'card', type: 'Refund', amountCents: 300 }),
    ]
    const { bills, rest } = splitBills(list, new Set(['card']))
    expect(bills.map((b) => [b.accountId, b.totalCents, b.items.length])).toEqual([['card', 700, 2]])
    expect(rest.map((t) => t.accountId)).toEqual(['bank'])
  })
})
