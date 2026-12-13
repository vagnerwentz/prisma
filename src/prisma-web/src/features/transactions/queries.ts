import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, unwrap, type Schemas } from '@/lib/api'
import type { paths } from '@/lib/api-types'
import { balancesKey, dashboardKey, fixedIncomeKey, holdingsKey, payoutsKey, portfolioKey, recurrencesKey, statementsKey, transactionsKey } from '@/lib/queryKeys'

export type Transaction = Schemas['TransactionResponse']

export type TransactionFilters = NonNullable<paths['/transactions']['get']['parameters']['query']>

// Período pela data da compra (docs/fase-1.md): a lista mostra o que aconteceu em cada dia. Vindo
// de uma categoria do resumo, pela data de caixa (dateBasis: 'Settlement', docs/fase-2.md, 2.2).
export function useTransactions(filters: TransactionFilters, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...transactionsKey, filters],
    enabled,
    // Trocar de mês mantém a lista anterior, esmaecida, até a nova chegar. De um modo para outro (2.16), não:
    // o total seria calculado com a lista errada.
    placeholderData: (previous, previousQuery) => {
      const before = previousQuery?.queryKey[1] as TransactionFilters | undefined
      return before && before.dateBasis === filters.dateBasis && String(before.type) === String(filters.type)
        ? keepPreviousData(previous)
        : undefined
    },
    queryFn: async () => unwrap(await api.GET('/transactions', { params: { query: filters } })),
  })
}

// Vocabulário do autocompletar (docs/fase-2.md, 2.8): uma requisição ao abrir Lançar; o filtro por
// tecla é local. Fica sob transactionsKey, então lançar algo novo o atualiza (invalidateMoney).
export function useDescriptionSuggestions() {
  return useQuery({
    queryKey: [...transactionsKey, 'descriptions'],
    queryFn: async () => unwrap(await api.GET('/transactions/descriptions')),
    staleTime: 5 * 60_000,
  })
}

// Um lançamento, com o estornado e o que ainda pode ser estornado (a tela "Estornar").
export function useTransaction(id: string | null) {
  return useQuery({
    queryKey: [...transactionsKey, 'detail', id],
    enabled: id !== null,
    queryFn: async () => unwrap(await api.GET('/transactions/{id}', { params: { path: { id: id! } } })),
  })
}

export type NewTransaction = Schemas['CreateTransactionRequest']

export function useCreateTransaction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: NewTransaction) => unwrap(await api.POST('/transactions', { body })),
    onSuccess: () => invalidateMoney(queryClient),
  })
}

// Lançamentos, totais das faturas, saldos das contas, o resumo e as séries andam juntos.
export function invalidateMoney(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: recurrencesKey }),
    queryClient.invalidateQueries({ queryKey: transactionsKey }),
    queryClient.invalidateQueries({ queryKey: statementsKey }),
    queryClient.invalidateQueries({ queryKey: balancesKey }),
    queryClient.invalidateQueries({ queryKey: dashboardKey }),
    queryClient.invalidateQueries({ queryKey: payoutsKey }),
    queryClient.invalidateQueries({ queryKey: holdingsKey }),
    queryClient.invalidateQueries({ queryKey: portfolioKey }),
    // O rendimento por conta de investimento (`byAccount`) depende das transferências ligadas aos aportes.
    queryClient.invalidateQueries({ queryKey: fixedIncomeKey }),
  ])
}

export type TransactionChanges = Schemas['UpdateTransactionRequest']
export type PurchaseChanges = Schemas['UpdateInstallmentPurchaseRequest']

// Toda mutação recarrega a lista (é ela que o painel do lançamento lê) e as faturas.
function useInvalidatingMutation<TInput, TOutput>(mutationFn: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => invalidateMoney(queryClient) })
}

// PATCH /transactions/{id}: um lançamento, ou uma parcela isolada (docs/fase-1.md, 2.2).
export const useUpdateTransaction = () =>
  useInvalidatingMutation(async ({ id, body }: { id: string; body: TransactionChanges }) =>
    unwrap(await api.PATCH('/transactions/{id}', { params: { path: { id } }, body })),
  )

// PATCH /installment-purchases/{id}: a compra inteira, redistribuindo as parcelas.
export const useUpdatePurchase = () =>
  useInvalidatingMutation(async ({ id, body }: { id: string; body: PurchaseChanges }) =>
    unwrap(await api.PATCH('/installment-purchases/{id}', { params: { path: { id } }, body })),
  )

// Muda a compra no cartão de fatura, sem mudar a data dela (docs/fase-2.md, 2.9); a parcelada anda
// inteira a partir de qualquer parcela. Mexe no total das faturas, no caixa e no Resumo.
export const useMoveStatement = () =>
  useInvalidatingMutation(async ({ id, direction }: { id: string; direction: Schemas['StatementShift'] }) =>
    unwrap(await api.POST('/transactions/{id}/move-statement', { params: { path: { id } }, body: { direction } })),
  )

// Exclusão é soft delete; restaurar é o "Desfazer" do aviso.
export const useDeleteTransaction = () =>
  useInvalidatingMutation(async (id: string) => {
    const { error, response } = await api.DELETE('/transactions/{id}', { params: { path: { id } } })
    if (!response.ok) throw new ApiError(response.status, error)
  })

export const useDeletePurchase = () =>
  useInvalidatingMutation(async (id: string) => {
    const { error, response } = await api.DELETE('/installment-purchases/{id}', { params: { path: { id } } })
    if (!response.ok) throw new ApiError(response.status, error)
  })

export const useRestoreTransaction = () =>
  useInvalidatingMutation(async (id: string) =>
    unwrap(await api.POST('/transactions/{id}/restore', { params: { path: { id } } })),
  )

export const useRestorePurchase = () =>
  useInvalidatingMutation(async (id: string) =>
    unwrap(await api.POST('/installment-purchases/{id}/restore', { params: { path: { id } } })),
  )

export type NewTransfer = Schemas['CreateTransferRequest']
export type StatementPayment = Schemas['PayStatementRequest']

// Transferência entre contas: duas pontas, fora de receita e despesa (docs/fase-1.md, 2.3).
export const useCreateTransfer = () =>
  useInvalidatingMutation(async (body: NewTransfer) => unwrap(await api.POST('/transfers', { body })))

// Paga o total da fatura; ela passa a "Paga".
export const usePayStatement = () =>
  useInvalidatingMutation(async ({ id, body }: { id: string; body: StatementPayment }) =>
    unwrap(await api.POST('/statements/{id}/pay', { params: { path: { id } }, body })),
  )
