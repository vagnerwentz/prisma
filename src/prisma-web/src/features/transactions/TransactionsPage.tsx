import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PrismLogo } from '@/components/brand/PrismLogo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { StaleFade } from '@/components/StaleFade'
import { useAccounts } from '@/features/accounts/queries'
import { categoryLabels, useCategories } from '@/features/categories/queries'
import type { PayoutView } from '@/features/investments/PayoutSheet'
import { formatMonth, monthOf, monthRange, shiftMonth, todayInSaoPaulo, type YearMonth } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import { toMonthParam, useMonthParam } from '@/lib/monthParam'
import { cn } from '@/lib/utils'
import { sheetEntry } from './editing'
import type { Lookups } from './EntryRows'
import {
  applyFilters,
  breakdown,
  byPlace,
  categoryLookup,
  compareMonths,
  payoutsCategoryKey,
  totalOf,
  uncategorizedKey,
} from './explore'
import { ModeSwitch, SearchAndAccount, type Mode } from './ExploreControls'
import { DayList, PlaceList } from './ExploreList'
import { ExploreSummary } from './ExploreSummary'
import { useTransactions, type TransactionFilters } from './queries'
import { buildTimeline } from './timeline'

// O painel (detalhes e edição) só carrega quando alguém toca num lançamento.
const EntrySheet = lazy(() => import('./EntrySheet'))
// Proventos do dia (docs/investimentos.md, etapa 5b): o painel deles, também só ao tocar.
const PayoutSheet = lazy(() => import('@/features/investments/PayoutSheet').then((m) => ({ default: m.PayoutSheet })))

// Lançamentos (docs/fase-2.md, 2.16): Tudo (pela data da compra), Saídas e Entradas (pela data de caixa, como o
// Resumo). Modo, categoria e conta ficam na URL: o Resumo e a Análise chegam por ela, e voltar mantém o filtro.
export function TransactionsPage() {
  const today = todayInSaoPaulo()
  // O mês fica na URL (?mes=2025-11): voltar, recarregar e abrir depois de um lançamento
  // antigo mostram o mês certo.
  const [month, setMonth] = useMonthParam()
  const previousMonth = shiftMonth(month, -1)

  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('categoria')
  const tipo = searchParams.get('tipo')
  // Link antigo, só com a categoria, é o das Saídas.
  const mode: Mode = tipo === 'entradas' ? 'In' : tipo === 'saidas' || category ? 'Out' : 'All'
  const sub = category ? searchParams.get('sub') : null
  const accountId = searchParams.get('conta')
  const byPlaceView = mode !== 'All' && searchParams.get('por') === 'lugar'
  const [search, setSearch] = useState('')
  const change = (changes: Record<string, string | null>) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) params.delete(name)
          else params.set(name, value)
        }
        return params
      },
      { replace: true },
    )
  const tipoOf = (next: Mode) => (next === 'All' ? null : next === 'Out' ? 'saidas' : 'entradas')

  const transactions = useTransactions(filtersFor(mode, month))
  const previous = useTransactions(filtersFor(mode, previousMonth), { enabled: mode !== 'All' })
  const accounts = useAccounts()
  const categories = useCategories()

  const lookup = useMemo(() => categoryLookup(categories.data ?? []), [categories.data])
  const lookups = useMemo<Lookups>(
    () => ({
      accounts: new Map((accounts.data ?? []).map((a) => [a.id, a.name])),
      categories: categoryLabels(categories.data ?? []),
    }),
    [accounts.data, categories.data],
  )
  const cardIds = useMemo(
    () => new Set((accounts.data ?? []).filter((a) => a.type === 'CreditCard').map((a) => a.id)),
    [accounts.data],
  )

  // Busca e conta valem para tudo o que a tela mostra; a categoria escolhe a parte, não a divisão.
  const base = useMemo(
    () => applyFilters(transactions.data ?? [], lookup, { accountId, search, category: null, sub: null }),
    [transactions.data, lookup, accountId, search],
  )
  const shown = useMemo(
    () => (mode === 'All' ? base : applyFilters(base, lookup, { accountId: null, search: '', category, sub })),
    [base, lookup, mode, category, sub],
  )
  const shownPrevious = useMemo(
    () => applyFilters(previous.data ?? [], lookup, { accountId, search, category, sub }),
    [previous.data, lookup, accountId, search, category, sub],
  )
  const result = useMemo(() => breakdown(base, lookup, category), [base, lookup, category])
  const days = useMemo(() => {
    if (mode === 'All') return buildTimeline(shown)
    const ordered = [...shown].sort(
      (a, b) => b.settlementDate.localeCompare(a.settlementDate) || b.purchaseDate.localeCompare(a.purchaseDate),
    )
    return buildTimeline(ordered, (t) => t.settlementDate)
  }, [shown, mode])
  const places = useMemo(() => (byPlaceView ? byPlace(shown, lookup) : []), [byPlaceView, shown, lookup])

  // Guarda a chave, não o lançamento: depois de editar, o painel lê a versão recarregada.
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  // Proventos: a visão é guardada ao tocar, não recalculada. Excluir um deles muda o grupo do dia, e o painel não
  // pode trocar de visão no meio da exclusão.
  const [payoutView, setPayoutView] = useState<PayoutView | null>(null)
  // Pela data de caixa, a parcela vem sozinha. O painel precisa da compra inteira: com uma parcela só, salvar
  // encolheria a compra para ela (2.16, regra 9). As parcelas têm a mesma data de compra.
  const [purchaseDate, setPurchaseDate] = useState<string | null>(null)
  const wholePurchase = mode !== 'All' && purchaseDate !== null && selectedKey !== null
  const purchase = useTransactions(
    { ...monthRange(monthOf(purchaseDate ?? today)), type: ['Expense'] },
    { enabled: wholePurchase },
  )
  const selected = selectedKey ? sheetEntry(days, wholePurchase ? (purchase.data ?? []) : null, selectedKey) : undefined
  const sheetReady = !wholePurchase || (purchase.isSuccess && !purchase.isPlaceholderData)
  // O lançamento saiu da lista (mudou de fatura, por exemplo): o painel fecha de vez. Sem isso, o "Desfazer" o
  // traria de volta à lista e o painel reabriria sozinho.
  const listReady = wholePurchase ? sheetReady : transactions.isSuccess && !transactions.isPlaceholderData
  if (selectedKey && listReady && !selected) setSelectedKey(null)

  const open = useCallback((key: string, installmentOf?: string) => {
    setPurchaseDate(installmentOf ?? null)
    setSelectedKey(key)
  }, [setPurchaseDate, setSelectedKey])

  const monthName = (value: YearMonth) => formatMonth(value).split(' de ')[0].toLowerCase()
  const categoryName = !category
    ? null
    : category === payoutsCategoryKey
      ? 'Proventos'
      : category === uncategorizedKey
        ? 'Sem categoria'
        : (lookups.categories.get(category)?.name ?? 'Categoria')
  const filtered = !!(category || accountId || search)
  const subName = sub ? result.slices.find((s) => s.key === sub)?.name : null
  const title = [
    mode === 'Out' ? 'Saiu' : 'Entrou',
    (subName ?? categoryName) ? `em ${subName ?? categoryName}` : null,
    search ? `com “${search}”` : null,
    `em ${monthName(month)}`,
    accountId ? `· ${lookups.accounts.get(accountId) ?? ''}` : null,
  ]
    .filter(Boolean)
    .join(' ')
  const clear = () => {
    setSearch('')
    change({ tipo: tipoOf(mode), categoria: null, sub: null, conta: null })
  }

  const loading = transactions.isPending || categories.isPending || accounts.isPending
  const count = shown.length
  const totalCents = totalOf(shown)
  const rows = { lookups, onOpen: open, onOpenPayouts: setPayoutView }

  return (
    <main className={cn('mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-5 pb-32', mode !== 'All' && 'lg:max-w-5xl')}>
      <MonthSwitcher month={month} onChange={setMonth} />

      {/* Presa sob o cabeçalho: trocar de modo não pede voltar ao topo. */}
      <div className="sticky top-[calc(3.5rem+1px+env(safe-area-inset-top))] z-10 -mx-4 bg-background px-4 py-2">
        <div className="mx-auto max-w-2xl">
          <ModeSwitch mode={mode} onChange={(next) => change({ tipo: tipoOf(next), categoria: null, sub: null })} />
        </div>
      </div>

      {transactions.isError && (
        <Alert variant="destructive">
          <AlertDescription>Não foi possível carregar os lançamentos. Tente novamente.</AlertDescription>
        </Alert>
      )}

      <div
        className={cn(
          'flex flex-col gap-4',
          mode !== 'All' && 'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-6',
        )}
      >
        {mode !== 'All' && (
          <StaleFade stale={transactions.isPlaceholderData} className="min-w-0">
            {loading ? (
              <Skeleton className="h-64 w-full rounded-3xl" />
            ) : (
              <ExploreSummary
                mode={mode}
                title={title}
                totalCents={totalCents}
                comparison={
                  previous.isSuccess && !previous.isPlaceholderData && !transactions.isPlaceholderData
                    ? compareMonths(shown, shownPrevious, toMonthParam(month), today)
                    : null
                }
                previousName={monthName(previousMonth)}
                result={result}
                categoryName={categoryName}
                category={category}
                sub={sub}
                onPick={(key) =>
                  change(
                    category
                      ? { tipo: tipoOf(mode), sub: sub === key ? null : key }
                      : { tipo: tipoOf(mode), categoria: key, sub: null },
                  )
                }
                onClearCategory={() => change({ tipo: tipoOf(mode), categoria: null, sub: null })}
              />
            )}
          </StaleFade>
        )}

        <div className="flex min-w-0 flex-col gap-3">
          <SearchAndAccount
            search={search}
            onSearch={setSearch}
            accounts={accounts.data ?? []}
            accountId={accountId}
            onAccount={(id) => change({ conta: id })}
          />

          {!loading && (mode !== 'All' || filtered) && (
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
              <p className="min-w-0 text-xs leading-tight text-muted-foreground" aria-live="polite">
                {mode !== 'All' && (
                  <span className="block text-sm font-semibold text-foreground tabular-nums">
                    {formatCents(totalCents).replace('-', '−')}
                  </span>
                )}
                {count} {count === 1 ? 'lançamento' : 'lançamentos'}
              </p>
              {filtered && (
                <Button variant="ghost" size="sm" className="ml-auto rounded-full" onClick={clear}>
                  Limpar filtros
                </Button>
              )}
              {mode !== 'All' && (
                <div className="flex shrink-0 rounded-full bg-muted p-0.5" role="group" aria-label="Organizar">
                  {(['dia', 'lugar'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={byPlaceView === (value === 'lugar')}
                      onClick={() => change({ tipo: tipoOf(mode), por: value === 'lugar' ? 'lugar' : null })}
                      className={cn(
                        'min-h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap',
                        byPlaceView === (value === 'lugar') ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
                      )}
                    >
                      Por {value}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {loading && <ListSkeleton />}

          {!loading && transactions.isSuccess && count === 0 && (
            <EmptyMonth month={month} onClear={filtered ? clear : undefined} />
          )}

          <StaleFade stale={transactions.isPlaceholderData}>
            {!loading && count > 0 && byPlaceView && <PlaceList places={places} {...rows} />}
            {!loading && count > 0 && !byPlaceView && (
              <DayList days={days} today={today} mode={mode} cardIds={cardIds} expanded={filtered} {...rows} />
            )}
          </StaleFade>
        </div>
      </div>

      {payoutView && (
        <Suspense>
          <PayoutSheet view={payoutView} onClose={() => setPayoutView(null)} />
        </Suspense>
      )}

      {selectedKey && sheetReady && selected?.kind !== 'payouts' && accounts.data && categories.data && (
        <Suspense>
          <EntrySheet
            entry={selected}
            onClose={() => setSelectedKey(null)}
            // Pela data de caixa, o mês da compra não é o da lista: editar não troca o mês.
            onMoved={mode === 'All' ? setMonth : () => {}}
            accounts={accounts.data}
            categories={categories.data}
            labels={lookups.categories}
          />
        </Suspense>
      )}
    </main>
  )
}

function filtersFor(mode: Mode, month: YearMonth): TransactionFilters {
  if (mode === 'All') return monthRange(month)
  return { ...monthRange(month), dateBasis: 'Settlement', type: mode === 'Out' ? ['Expense', 'Refund'] : ['Income'] }
}

function ListSkeleton() {
  return (
    <div className="surface flex flex-col rounded-2xl py-1" aria-busy aria-label="Carregando lançamentos">
      <Skeleton className="mx-4 mt-3 mb-0.5 h-3 w-20" />
      <div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="size-10 rounded-xl" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  )
}

function EmptyMonth({ month, onClear }: { month: YearMonth; onClear?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed px-6 py-12 text-center">
      <PrismLogo className="size-14 text-muted-foreground" />
      <div className="flex flex-col gap-1">
        <p className="font-display text-2xl">Nada por aqui</p>
        <p className="text-sm text-muted-foreground">
          Nenhum lançamento {onClear ? 'assim ' : ''}em {formatMonth(month).toLowerCase()}.
        </p>
      </div>
      {onClear ? (
        <Button variant="outline" className="rounded-full" onClick={onClear}>
          Limpar filtros
        </Button>
      ) : (
        <Button asChild className="rounded-full">
          <Link to="/lancar">Fazer um lançamento</Link>
        </Button>
      )}
    </div>
  )
}
