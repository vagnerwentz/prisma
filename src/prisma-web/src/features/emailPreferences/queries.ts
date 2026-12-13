import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from '@/lib/api'
import { emailPreferencesKey } from '@/lib/queryKeys'

// O que a pessoa recebe (docs/admin-email.md, seção 5): hoje uma escolha só, o e-mail de relacionamento.
export function useEmailPreferences() {
  return useQuery({
    queryKey: emailPreferencesKey,
    queryFn: async () => unwrap(await api.GET('/email/preferences')),
  })
}

export function useUpdateEmailPreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (relationship: boolean) => unwrap(await api.PUT('/email/preferences', { body: { relationship } })),
    onSuccess: (preferences) => queryClient.setQueryData(emailPreferencesKey, preferences),
  })
}

// O link do e-mail: o token já diz de quem é, então não precisa de sessão. É um POST, nunca um GET (docs/admin-email.md, seção 5).
export function useUnsubscribe() {
  return useMutation({
    mutationFn: async (token: string) => unwrap(await api.POST('/email/unsubscribe', { params: { query: { t: token } } })),
  })
}
