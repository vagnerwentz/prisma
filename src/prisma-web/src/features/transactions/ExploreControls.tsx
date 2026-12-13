import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '@/components/BottomSheet'
import { AccountTile } from '@/components/brand/Tiles'
import type { Account } from '@/features/accounts/queries'
import { cn } from '@/lib/utils'

export type Mode = 'All' | 'Out' | 'In'

const modes: { value: Mode; label: string }[] = [
  { value: 'All', label: 'Tudo' },
  { value: 'Out', label: 'Saídas' },
  { value: 'In', label: 'Entradas' },
]

export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div role="group" aria-label="O que mostrar" className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
      {modes.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            'min-h-9 rounded-full text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
            mode === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function SearchAndAccount({
  search,
  onSearch,
  accounts,
  accountId,
  onAccount,
}: {
  search: string
  onSearch: (text: string) => void
  accounts: Account[]
  accountId: string | null
  onAccount: (id: string | null) => void
}) {
  const [picking, setPicking] = useState(false)
  const selected = accounts.find((a) => a.id === accountId)

  return (
    <div className="flex gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Buscar"
          aria-label="Buscar lançamentos"
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {search && (
          <button type="button" aria-label="Limpar busca" onClick={() => onSearch('')} className="-mr-2 rounded-full p-2">
            <X className="size-4" />
          </button>
        )}
      </label>
      <button
        type="button"
        onClick={() => setPicking(true)}
        aria-haspopup="dialog"
        className={cn(
          'flex min-h-11 max-w-[45%] shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
          selected ? 'border-foreground bg-foreground text-background' : 'border-border bg-card',
        )}
      >
        <span className="truncate">{selected?.name ?? 'Conta'}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden />
      </button>

      <BottomSheet open={picking} onClose={() => setPicking(false)}>
        <h2 className="px-5 pt-2 pb-3 font-display text-2xl">Conta ou cartão</h2>
        <ul className="min-h-0 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          {[null, ...accounts].map((account) => (
            <li key={account?.id ?? 'all'}>
              <button
                type="button"
                aria-pressed={(account?.id ?? null) === accountId}
                onClick={() => {
                  onAccount(account?.id ?? null)
                  setPicking(false)
                }}
                className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left font-medium transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60 active:bg-muted/70"
              >
                {account && <AccountTile name={account.name} type={account.type} />}
                <span className="min-w-0 flex-1 truncate">{account?.name ?? 'Todas as contas'}</span>
                {(account?.id ?? null) === accountId && <Check className="size-4" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </div>
  )
}
