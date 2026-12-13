// Explorar os lançamentos (docs/fase-2.md, 2.16). Contas puras sobre a lista que a API já devolve: nada aqui
// decide data de caixa nem fatura (isso é do domínio); só soma, filtra e agrupa o que veio.
import type { CategoryNode } from '@/features/categories/queries'
import type { PayoutKind } from '@/features/investments/payouts'
import { formatCents } from '@/lib/money'

export type Explorable = {
  id: string
  type: 'Expense' | 'Income' | 'Transfer' | 'Refund' | 'TradeSettlement'
  amountCents: number
  description?: string | null
  categoryId?: string | null
  accountId: string
  purchaseDate: string
  settlementDate: string
  payoutKind?: PayoutKind | string | null
  assetSymbol?: string | null
}

export type Filters = { accountId: string | null; search: string; category: string | null; sub: string | null }

export const uncategorizedKey = 'sem'
export const payoutsCategoryKey = 'proventos'

export type Bucket = { key: string; name: string; icon: string | null; color: string | null }
type Place = { root: Bucket; leaf: Bucket }

const uncategorized: Bucket = { key: uncategorizedKey, name: 'Sem categoria', icon: null, color: '#94a3b8' }
const payouts: Bucket = { key: payoutsCategoryKey, name: 'Proventos', icon: 'sprout', color: '#06b6d4' }

// No plural: aqui são faixas que somam vários (no lançamento, o rótulo é singular).
const payoutSlices: Record<PayoutKind, string> = { Dividend: 'Dividendos', InterestOnEquity: 'JCP', FundIncome: 'Rendimentos' }

export type CategoryLookup = Map<string, Place>

// Id de categoria ou subcategoria → a raiz e a folha. O lançado direto na raiz é a folha "Geral".
export function categoryLookup(tree: CategoryNode[]): CategoryLookup {
  const lookup: CategoryLookup = new Map()
  for (const node of tree) {
    const root = { key: node.id, name: node.name, icon: node.icon ?? null, color: node.color ?? null }
    lookup.set(node.id, { root, leaf: { ...root, key: `${node.id}*`, name: 'Geral' } })
    for (const child of node.subcategories)
      lookup.set(child.id, {
        root,
        leaf: { key: child.id, name: child.name, icon: child.icon ?? root.icon, color: child.color ?? root.color },
      })
  }
  return lookup
}

export function placeOf(t: Explorable, lookup: CategoryLookup): Place {
  if (t.payoutKind) {
    const name = payoutSlices[t.payoutKind as PayoutKind] ?? payouts.name
    return { root: payouts, leaf: { ...payouts, key: t.payoutKind, name } }
  }
  return (t.categoryId ? lookup.get(t.categoryId) : undefined) ?? { root: uncategorized, leaf: uncategorized }
}

// Estorno abate a despesa e nunca é receita (CLAUDE.md, glossário).
export const signedCents = (t: Explorable) => (t.type === 'Refund' ? -t.amountCents : t.amountCents)

export const totalOf = (list: Explorable[]) => list.reduce((sum, t) => sum + signedCents(t), 0)

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

export function titleOf(t: Explorable, lookup: CategoryLookup): string {
  const description = t.description?.trim()
  if (description) return description
  // Provento sem descrição é o ativo: "por lugar" mostra quem pagou.
  if (t.payoutKind && t.assetSymbol) return t.assetSymbol
  const { root, leaf } = placeOf(t, lookup)
  if (leaf.name !== 'Geral' && leaf.key !== uncategorizedKey) return leaf.name
  return root.key === uncategorizedKey ? (t.type === 'Refund' ? 'Estorno' : 'Sem descrição') : root.name
}

export function applyFilters<T extends Explorable>(list: T[], lookup: CategoryLookup, filters: Filters): T[] {
  const needle = normalize(filters.search)
  return list.filter((t) => {
    if (filters.accountId && t.accountId !== filters.accountId) return false
    const { root, leaf } = placeOf(t, lookup)
    if (filters.category && root.key !== filters.category) return false
    if (filters.sub && leaf.key !== filters.sub) return false
    return !needle || normalize(`${titleOf(t, lookup)} ${root.name} ${leaf.name}`).includes(needle)
  })
}

export type Slice = Bucket & { totalCents: number; count: number }

// Por categoria raiz; com `category`, pelas folhas dela. Faixa zerada ou negativa some e o estorno que foi junto
// é informado (regra da 2.2).
export function breakdown(list: Explorable[], lookup: CategoryLookup, category: string | null) {
  const slices = new Map<string, Slice>()
  for (const t of list) {
    const { root, leaf } = placeOf(t, lookup)
    if (category && root.key !== category) continue
    const bucket = category ? leaf : root
    const slice = slices.get(bucket.key) ?? { ...bucket, totalCents: 0, count: 0 }
    slice.totalCents += signedCents(t)
    slice.count += 1
    slices.set(bucket.key, slice)
  }
  const all = [...slices.values()]
  return {
    slices: all.filter((s) => s.totalCents > 0).sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name)),
    hiddenRefundCents: -all.filter((s) => s.totalCents < 0).reduce((sum, s) => sum + s.totalCents, 0),
  }
}

export type Comparison =
  | { kind: 'future' }
  | { kind: 'full'; changeCents: number; hasPrevious: boolean }
  | { kind: 'partial'; day: number; changeCents: number; laterCents: number; hasPrevious: boolean }

// Mês em curso se compara com o mesmo trecho do anterior: 13 dias contra 30 engana (2.16, regra 4).
export function compareMonths(
  current: Explorable[],
  previous: Explorable[],
  month: string,
  today: string,
): Comparison {
  const currentMonth = today.slice(0, 7)
  if (month > currentMonth) return { kind: 'future' }

  const day = Number(today.slice(8))
  const [year, number] = currentMonth.split('-').map(Number)
  const partial = month === currentMonth && day < new Date(Date.UTC(year, number, 0)).getUTCDate()
  const upTo = (list: Explorable[]) => (partial ? list.filter((t) => Number(t.settlementDate.slice(8)) <= day) : list)

  const now = totalOf(upTo(current))
  const before = upTo(previous)
  const result = { changeCents: now - totalOf(before), hasPrevious: before.length > 0 }
  return partial
    ? { kind: 'partial', day, laterCents: totalOf(current) - now, ...result }
    : { kind: 'full', ...result }
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// A frase da comparação (2.16, regra 4). `later`: o que ainda está por vir no mês em curso.
export function comparisonText(comparison: Comparison, previousName: string) {
  if (comparison.kind === 'future') return { text: 'O que já está previsto para o mês.', later: null }
  const partial = comparison.kind === 'partial'
  const when = partial ? `Até o dia ${comparison.day}: ` : ''
  const later = partial && comparison.laterCents > 0 ? `Mais ${formatCents(comparison.laterCents)} previstos para depois de hoje.` : null
  if (!comparison.hasPrevious) return { text: capitalized(`${when}nada em ${previousName} para comparar.`), later }
  const change = comparison.changeCents
  const body =
    change === 0
      ? `igual a ${previousName}`
      : `${formatCents(Math.abs(change))} ${change > 0 ? 'a mais' : 'a menos'} que em ${previousName}`
  const text = `${when}${body}${partial ? ', no mesmo período' : ''}.`
  return { text: capitalized(text), later }
}

export type PlaceGroup<T> = Bucket & { totalCents: number; items: T[] }

// "Por lugar": a descrição, sem caixa nem acento, é o estabelecimento (2.16, regra 7).
export function byPlace<T extends Explorable>(list: T[], lookup: CategoryLookup): PlaceGroup<T>[] {
  const groups = new Map<string, PlaceGroup<T>>()
  for (const t of list) {
    const name = titleOf(t, lookup)
    const key = normalize(name)
    const { leaf } = placeOf(t, lookup)
    const group = groups.get(key) ?? { key, name, icon: leaf.icon, color: leaf.color, totalCents: 0, items: [] }
    group.totalCents += signedCents(t)
    group.items.push(t)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name))
}

export type Bill<T> = { accountId: string; items: T[]; totalCents: number }

// As compras no cartão de um mesmo dia de caixa (o vencimento) viram um bloco só (2.16, regra 6).
export function splitBills<T extends Explorable>(dayItems: T[], cardIds: Set<string>) {
  const bills = new Map<string, Bill<T>>()
  const rest: T[] = []
  for (const t of dayItems) {
    if (!cardIds.has(t.accountId)) {
      rest.push(t)
      continue
    }
    const bill = bills.get(t.accountId) ?? { accountId: t.accountId, items: [], totalCents: 0 }
    bill.items.push(t)
    bill.totalCents += signedCents(t)
    bills.set(t.accountId, bill)
  }
  return { bills: [...bills.values()], rest }
}
