import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { AccountTile, EntryTile } from '@/components/brand/Tiles'
import type { PayoutView } from '@/features/investments/PayoutSheet'
import { formatDayHeading, formatShortDate } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import { cn } from '@/lib/utils'
import { entryKey } from './editing'
import { EntryRow, type Lookups, type OpenEntry } from './EntryRows'
import { splitBills, totalOf, type PlaceGroup } from './explore'
import type { Mode } from './ExploreControls'
import type { Transaction } from './queries'
import type { TimelineDay, TimelineEntry } from './timeline'

type RowProps = {
  lookups: Lookups
  onOpen: OpenEntry
  onOpenPayouts: (view: PayoutView) => void
}

const signed = (cents: number) => formatCents(cents).replace('-', '−')

// As transações dentro de uma entrada agrupada, para somar e saber a conta.
function transactionsOf(entry: TimelineEntry<Transaction>): Transaction[] {
  if (entry.kind === 'single') return [entry.transaction]
  if (entry.kind === 'purchase') return entry.installments
  if (entry.kind === 'payouts') return entry.items
  return []
}

// O mês numa superfície só, com o dia como subtítulo: um cartão por dia deixava um mês esparso com uns cinco
// lançamentos por tela. Fora do Tudo, o dia mostra a soma, e em Saídas o cartão vira um bloco "Fatura".
export function DayList({
  days,
  today,
  mode,
  cardIds,
  expanded,
  ...rows
}: {
  days: TimelineDay<Transaction>[]
  today: string
  mode: Mode
  cardIds: Set<string>
  expanded: boolean
} & RowProps) {
  const cash = mode !== 'All'
  return (
    <div className="surface overflow-clip rounded-2xl py-1">
      {days.map((day) => (
        <section key={day.date} className="[&+&]:border-t [&+&]:border-border/60">
          <h2 className="flex justify-between gap-3 px-4 pt-3 pb-0.5 text-xs font-medium text-muted-foreground">
            <span>{formatDayHeading(day.date, today)}</span>
            {cash && <span className="tabular-nums">{signed(totalOf(day.entries.flatMap(transactionsOf)))}</span>}
          </h2>
          <ul>
            {mode === 'Out' ? (
              <WithBills entries={day.entries} date={day.date} cardIds={cardIds} expanded={expanded} {...rows} />
            ) : (
              day.entries.map((entry) => <EntryRow key={entryKey(entry)} entry={entry} cash={cash} {...rows} />)
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}

// As compras no cartão do mesmo vencimento ficam num bloco (docs/fase-2.md, 2.16, regra 6).
function WithBills({
  entries,
  date,
  cardIds,
  expanded,
  ...rows
}: {
  entries: TimelineEntry<Transaction>[]
  date: string
  cardIds: Set<string>
  expanded: boolean
} & RowProps) {
  const cardOf = (entry: TimelineEntry<Transaction>) =>
    entry.kind === 'single' || entry.kind === 'purchase'
      ? transactionsOf(entry).find((t) => cardIds.has(t.accountId))?.accountId
      : undefined
  const { bills } = splitBills(entries.flatMap(transactionsOf), cardIds)
  const row = (entry: TimelineEntry<Transaction>) => <EntryRow key={entryKey(entry)} entry={entry} cash {...rows} />

  return (
    <>
      {bills.map((bill) => (
        <BillBlock
          key={`${date}${bill.accountId}`}
          name={rows.lookups.accounts.get(bill.accountId) ?? ''}
          totalCents={bill.totalCents}
          count={bill.items.length}
          expanded={expanded}
        >
          {entries.filter((entry) => cardOf(entry) === bill.accountId).map(row)}
        </BillBlock>
      ))}
      {entries.filter((entry) => !cardOf(entry)).map(row)}
    </>
  )
}

// Fechada, a fatura é uma linha; aberta, as compras. Com filtro, já vem aberta: a pessoa procura as linhas.
function BillBlock({
  name,
  totalCents,
  count,
  expanded,
  children,
}: {
  name: string
  totalCents: number
  count: number
  expanded: boolean
  children: ReactNode
}) {
  const [choice, setChoice] = useState<boolean | null>(null)
  const open = choice ?? expanded
  return (
    <li className="mx-2 my-1.5 rounded-2xl bg-muted/60">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setChoice(!open)}
        className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
      >
        <AccountTile name={name} type="CreditCard" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="leading-snug font-medium text-pretty">Fatura {name}</span>
          <span className="text-sm text-muted-foreground">
            {count} {count === 1 ? 'compra' : 'compras'}
          </span>
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{signed(totalCents)}</span>
        <Chevron open={open} />
      </button>
      {open && <ul className="[&>li>*]:px-2">{children}</ul>}
    </li>
  )
}

// "Por lugar" (regra 7): o estabelecimento, quantas vezes e a média; tocar abre os lançamentos dele.
export function PlaceList({ places, ...rows }: { places: PlaceGroup<Transaction>[] } & RowProps) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  return (
    <ul className="surface overflow-clip rounded-2xl py-1">
      {places.map((place) => {
        const open = openKey === place.key
        const times = place.items.length
        return (
          <li key={place.key}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenKey(open ? null : place.key)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
            >
              <EntryTile description={place.name} category={{ name: place.name, icon: place.icon, color: place.color }} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{place.name}</span>
                <span className="text-sm text-muted-foreground">
                  {times === 1
                    ? formatShortDate(place.items[0].settlementDate)
                    : `${times} vezes · média ${formatCents(Math.round(place.totalCents / times))}`}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{signed(place.totalCents)}</span>
              <Chevron open={open} />
            </button>
            {open && (
              <ul className="mx-2 mb-1.5 rounded-2xl bg-muted/60 [&>li>*]:px-2">
                {place.items.map((t) => (
                  <EntryRow key={t.id} entry={lineOf(t)} cash {...rows} />
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}

// Um lançamento sozinho, como a linha do dia o espera.
function lineOf(t: Transaction): TimelineEntry<Transaction> {
  if (t.assetId) return { kind: 'payouts', key: t.id, accountId: t.accountId, items: [t], totalCents: t.amountCents }
  if (t.installmentPurchaseId)
    return { kind: 'purchase', purchaseId: t.installmentPurchaseId, installments: [t], totalCents: t.amountCents }
  return { kind: 'single', transaction: t }
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      aria-hidden
      className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out', open && 'rotate-180')}
    />
  )
}
