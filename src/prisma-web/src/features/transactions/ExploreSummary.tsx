import { Info, X } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { BottomSheet } from '@/components/BottomSheet'
import { CategoryTile } from '@/components/brand/Tiles'
import { shareOf, hiddenRefundsNotice } from '@/features/dashboard/categories'
import { formatCents } from '@/lib/money'
import { cn } from '@/lib/utils'
import { breakdown, comparisonText, type Comparison, type Slice } from './explore'

export type ExploreMode = 'Out' | 'In'

// Entradas em tons frios, nunca verde (CLAUDE.md, 7.1). Saídas na cor da categoria; dentro dela, em degraus de luz.
const coolShades = ['#8b5cf6', '#3b82f6', '#22d3ee', '#a78bfa', '#93c5fd']
function sliceColor(mode: ExploreMode, slice: Slice, index: number, inside: boolean): string {
  if (mode === 'In') return coolShades[index % coolShades.length]
  const color = slice.color ?? '#94a3b8'
  return inside ? `oklch(from ${color} calc(l + ${(index % 5) * 0.07}) c h)` : color
}

const signed = (cents: number) => formatCents(cents).replace('-', '−')

// O quadro do topo de Saídas e Entradas (docs/fase-2.md, 2.16): o número, a comparação e do que ele é feito.
export function ExploreSummary({
  mode,
  title,
  totalCents,
  comparison,
  previousName,
  result,
  categoryName,
  category,
  sub,
  onPick,
  onClearCategory,
}: {
  mode: ExploreMode
  title: string
  totalCents: number
  comparison: Comparison | null
  previousName: string
  result: ReturnType<typeof breakdown>
  categoryName: string | null
  category: string | null
  sub: string | null
  onPick: (key: string) => void
  onClearCategory: () => void
}) {
  const [explaining, setExplaining] = useState(false)
  const [detailing, setDetailing] = useState(false)
  const { slices, hiddenRefundCents } = result
  const whole = slices.reduce((sum, s) => sum + s.totalCents, 0)
  const inside = category !== null
  // Categoria sem subcategoria usada: a única fatia seria ela mesma, repetida ao lado do botão de voltar.
  const onlyItself = inside && slices.length === 1 && (slices[0].key === category || slices[0].key === `${category}*`)
  const parts = onlyItself ? [] : slices
  const text = comparison && comparisonText(comparison, previousName)
  const notice = hiddenRefundsNotice(hiddenRefundCents)

  return (
    <section className="surface relative flex flex-col gap-3 overflow-hidden rounded-3xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-medium text-foreground/75">{title}</h2>
        <button
          type="button"
          aria-label="Como este número é contado"
          aria-expanded={explaining}
          onClick={() => setExplaining((open) => !open)}
          className="-m-2 rounded-full p-2 text-muted-foreground transition-colors hover:text-foreground aria-expanded:text-foreground"
        >
          <Info className="size-4" />
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className={cn('font-display text-[clamp(2.5rem,11vw,3.25rem)] leading-none tabular-nums', mode === 'In' && 'text-spectrum w-fit')}>
          {signed(totalCents)}
        </p>
        {text && <p className="text-xs leading-relaxed text-muted-foreground">{text.text}</p>}
        {text?.later && <p className="text-xs leading-relaxed text-muted-foreground">{text.later}</p>}
      </div>

      {explaining && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {mode === 'Out'
            ? 'Conta no mês em que o dinheiro sai: a compra no cartão entra no mês da fatura, e cada linha mostra o dia em que você comprou. Estornos abatem. Transferências não contam.'
            : 'Conta no mês em que o dinheiro entra. Transferências e estornos não são receita.'}{' '}
          Sem filtro, é o mesmo número do Resumo.
        </p>
      )}

      {(parts.length > 0 || inside) && (
        <>
          {/* Cada faixa é um botão alto o bastante para o dedo, com a barra fina no meio. */}
          <div className={cn('flex h-6 items-center gap-0.5', onlyItself && 'hidden')} role="group" aria-label="Divisão do total">
            {parts.map((slice, index) => (
              <button
                key={slice.key}
                type="button"
                aria-label={`${slice.name}: ${formatCents(slice.totalCents)}`}
                onClick={() => onPick(slice.key)}
                className="flex h-6 min-w-1.5 items-center outline-none first:*:rounded-l-full last:*:rounded-r-full focus-visible:ring-2 focus-visible:ring-ring"
                style={{ flex: `${slice.totalCents} 1 0%` }}
              >
                <span
                  className={cn('h-2.5 w-full transition-opacity duration-200 ease-out', sub && sub !== slice.key && 'opacity-25')}
                  style={{ background: sliceColor(mode, slice, index, inside) }}
                />
              </button>
            ))}
          </div>

          {/* A fileira desliza; o esmaecido na borda diz que há mais. */}
          <div
            key={category ?? 'all'}
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(90deg,#000_92%,transparent)] [scrollbar-width:none] sm:-mx-5 sm:px-5"
          >
            {inside && (
              <button type="button" onClick={onClearCategory} className={pillClass(false, 'px-3.5 text-sm font-semibold')}>
                <X className="size-4" aria-hidden />
                <span className="sr-only">Voltar de </span>
                {categoryName}
              </button>
            )}
            {parts.map((slice, index) => (
              <button
                key={slice.key}
                type="button"
                aria-pressed={sub === slice.key}
                onClick={() => onPick(slice.key)}
                className={pillClass(sub === slice.key, 'pr-3 pl-1.5')}
              >
                <CategoryTile name={slice.name} icon={slice.icon} color={sliceColor(mode, slice, index, false)} />
                <span className="flex flex-col items-start whitespace-nowrap">
                  <span className={cn('text-xs', sub === slice.key ? 'opacity-75' : 'text-muted-foreground')}>
                    {slice.name} · {shareOf(slice.totalCents, whole)}%
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatCents(slice.totalCents)}</span>
                </span>
              </button>
            ))}
          </div>

          {parts.length > 1 && (
            <button
              type="button"
              onClick={() => setDetailing(true)}
              className="-my-1 self-center rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              Ver a divisão completa
            </button>
          )}
        </>
      )}
      {notice && <p className="text-xs text-muted-foreground">{notice}</p>}

      <BottomSheet open={detailing} onClose={() => setDetailing(false)}>
        <h2 className="px-5 pt-2 pb-3 font-display text-2xl">
          {categoryName ?? (mode === 'Out' ? 'Para onde foi' : 'De onde veio')}
        </h2>
        <ul className="min-h-0 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          {slices.map((slice, index) => (
            <li key={slice.key}>
              <button
                type="button"
                onClick={() => {
                  onPick(slice.key)
                  setDetailing(false)
                }}
                className="flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
              >
                <CategoryTile name={slice.name} icon={slice.icon} color={sliceColor(mode, slice, index, false)} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium">{slice.name}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCents(slice.totalCents)}</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="meter-fill block h-full"
                      style={
                        {
                          '--fill': `${(slice.totalCents / slices[0].totalCents) * 100}%`,
                          background: sliceColor(mode, slice, index, inside),
                        } as CSSProperties
                      }
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {slice.count} {slice.count === 1 ? 'lançamento' : 'lançamentos'} · {shareOf(slice.totalCents, whole)}%
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </section>
  )
}

const pillClass = (selected: boolean, extra: string) =>
  cn(
    'flex min-h-13 shrink-0 items-center gap-2 rounded-2xl border py-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
    selected ? 'border-foreground bg-foreground text-background' : 'border-border hover:bg-muted/40',
    extra,
  )
