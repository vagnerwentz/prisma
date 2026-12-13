import { memo } from 'react'
import { Link } from 'react-router'
import { AccountTile, AssetTile, EntryTile, TransferTile } from '@/components/brand/Tiles'
import type { CategoryLabel } from '@/features/categories/queries'
import type { PayoutView } from '@/features/investments/PayoutSheet'
import { logoSrc } from '@/features/investments/assets'
import { payoutKindLabels, type PayoutKind } from '@/features/investments/payouts'
import { formatShortDate } from '@/lib/dates'
import { shortInstallments } from '@/lib/money'
import { Amount } from './Amount'
import { entryKey } from './editing'
import type { Transaction } from './queries'
import { movedLabel } from './statementMove'
import type { TimelineEntry } from './timeline'

export type Lookups = { accounts: Map<string, string>; categories: Map<string, CategoryLabel> }

// Abre o painel do lançamento. installmentOf: a data da compra, quando a linha é uma parcela vista pela data de caixa.
export type OpenEntry = (key: string, installmentOf?: string) => void

// Memoizada: abrir e fechar o painel muda o estado da página, e sem isso cada toque redesenhava o mês
// inteiro (4.792 linhas: ~600 ms para fechar). A linha só depende do que recebe: o lançamento (objeto
// novo quando a lista recarrega), os nomes de conta e categoria, e onOpen, que é o setter estável do
// estado da página e recebe a chave.
export const EntryRow = memo(function EntryRow({
  entry,
  cash,
  lookups,
  onOpen,
  onOpenPayouts,
}: {
  entry: TimelineEntry<Transaction>
  // Pela data de caixa (2.16): a linha diz o dia da compra quando ele é outro, e a parcela é uma só.
  cash: boolean
  lookups: Lookups
  onOpen: OpenEntry
  onOpenPayouts: (view: PayoutView) => void
}) {
  if (entry.kind === 'transfer') return <TransferRow entry={entry} lookups={lookups} onOpen={() => onOpen(entryKey(entry))} />
  if (entry.kind === 'single' && entry.transaction.type === 'TradeSettlement')
    return <SettlementRow transaction={entry.transaction} lookups={lookups} />
  if (entry.kind === 'payouts')
    return (
      <PayoutsRow
        entry={entry}
        lookups={lookups}
        onOpen={() =>
          onOpenPayouts(
            entry.items.length === 1
              ? { kind: 'edit', id: entry.items[0].id }
              : { kind: 'day', ids: entry.items.map((t) => t.id) },
          )
        }
      />
    )
  const first = entry.kind === 'single' ? entry.transaction : entry.installments[0]
  const category = first.categoryId ? lookups.categories.get(first.categoryId) : undefined
  const account = lookups.accounts.get(first.accountId)
  const amount = entry.kind === 'single' ? first.amountCents : entry.totalCents
  const installments = entry.kind === 'purchase' ? entry.installments.length : 0

  const isRefund = first.type === 'Refund'
  const title = first.description || category?.name || (isRefund ? 'Estorno' : 'Sem descrição')
  // Estorno se reconhece na linha (docs/fase-2.md, 2.5): o valor tem "+" em tinta, não no espectro.
  const bought =
    cash && first.settlementDate !== first.purchaseDate ? `comprou ${formatShortDate(first.purchaseDate).slice(0, 5)}` : null
  const details = [
    isRefund && title !== 'Estorno' ? 'Estorno' : null,
    category && category.name !== title ? category.name : null,
    cash && first.installmentNumber ? `parcela ${first.installmentNumber}` : null,
    bought ?? account,
  ].filter(Boolean)
  // Compra movida de fatura: a fatura numa linha própria, para caber inteira até em 320px.
  const moved = movedLabel(first)

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(entryKey(entry), entry.kind === 'purchase' ? first.purchaseDate : undefined)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
      >
        <EntryTile description={first.description} category={category} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{title}</p>
          {details.length > 0 && <p className="truncate text-sm text-muted-foreground">{details.join(' · ')}</p>}
          {moved && <p className="truncate text-xs text-muted-foreground">{moved}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          {/* Débito automático com o valor médio, a conferir (docs/fase-2.md, 2.15, regra 8). */}
          {first.amountEstimated ? (
            <>
              <span className="flex items-baseline gap-1">
                <span className="text-muted-foreground">≈</span>
                <Amount type={first.type} cents={amount} />
              </span>
              <span className="text-xs text-muted-foreground">a conferir</span>
            </>
          ) : (
            <Amount type={first.type} cents={amount} />
          )}
          {installments > 1 && (
            <span className="text-xs text-muted-foreground tabular-nums">{shortInstallments(amount, installments)}</span>
          )}
        </div>
      </button>
    </li>
  )
})

// Transferência: origem → destino, valor sem sinal (não é receita nem despesa; docs/fase-1.md, 2.3).
function TransferRow({
  entry,
  lookups,
  onOpen,
}: {
  entry: Extract<TimelineEntry<Transaction>, { kind: 'transfer' }>
  lookups: Lookups
  onOpen: () => void
}) {
  const leg = entry.out ?? entry.in
  const route = [entry.out, entry.in].map((t) => (t ? lookups.accounts.get(t.accountId) : '…')).join(' → ')
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
      >
        <TransferTile payment={!!entry.in?.statementId} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{leg?.description}</p>
          <p className="truncate text-sm text-muted-foreground">{route}</p>
        </div>
        <Amount type="Transfer" cents={entry.amountCents} className="text-muted-foreground" />
      </button>
    </li>
  )
}

// Liquidação de uma nota de corretagem (I.8, docs/investimentos.md): o caixa da conta que a nota mexeu. Não é receita nem despesa
// (o valor leva "−" ou "+" em tinta, nunca no espectro) e não se edita aqui: tocar abre a nota, que manda.
function SettlementRow({ transaction, lookups }: { transaction: Transaction; lookups: Lookups }) {
  const incoming = transaction.transferDirection === 'In'
  const account = lookups.accounts.get(transaction.accountId) ?? ''
  return (
    <li>
      <Link
        to={`/contas/investimentos?aba=notas&nota=${transaction.tradeNoteId ?? ''}`}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
      >
        {/* O logo da conta que a nota liquidou (a Íon, por exemplo); sem logo, o ícone de investimento. */}
        <AccountTile name={account} type="Investment" />
        <div className="min-w-0 flex-1">
          {/* Quebra em vez de cortar: em 320px o valor ocupa metade da linha. */}
          <p className="font-medium text-pretty">{incoming ? 'Venda de ativos' : 'Compra de ativos'}</p>
          <p className="text-sm text-pretty text-muted-foreground">{`${account} · nota de corretagem`}</p>
        </div>
        <Amount type={incoming ? 'Refund' : 'Expense'} cents={transaction.amountCents} />
      </Link>
    </li>
  )
}

// Proventos do dia nesta conta (docs/investimentos.md, etapa 5b): um só mostra o tipo e o ativo; vários, quantos
// e quais. O valor é receita, no espectro.
function PayoutsRow({
  entry,
  lookups,
  onOpen,
}: {
  entry: Extract<TimelineEntry<Transaction>, { kind: 'payouts' }>
  lookups: Lookups
  onOpen: () => void
}) {
  const [first] = entry.items
  const single = entry.items.length === 1
  const symbols = entry.items.map((t) => t.assetSymbol ?? '').filter(Boolean)
  const title = single
    ? `${payoutKindLabels[first.payoutKind as PayoutKind]} · ${first.assetSymbol ?? ''}`
    : `Proventos · ${entry.items.length} ativos`
  const details = [single ? null : symbols.join(', '), lookups.accounts.get(entry.accountId)].filter(Boolean)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
      >
        <AssetTile
          symbol={first.assetSymbol ?? ''}
          logo={
            first.assetId && first.assetKind
              ? logoSrc({ id: first.assetId, kind: first.assetKind, hasLogo: !!first.assetHasLogo })
              : undefined
          }
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{title}</p>
          {details.length > 0 && <p className="truncate text-sm text-muted-foreground">{details.join(' · ')}</p>}
        </div>
        <Amount type="Income" cents={entry.totalCents} />
      </button>
    </li>
  )
}
