// Chaves do TanStack Query compartilhadas entre telas: um lançamento no cartão muda o total da
// fatura, e editar a fatura muda o vencimento dos lançamentos. Os saldos mudam com qualquer lançamento.
export const transactionsKey = ['transactions'] as const
export const statementsKey = ['statements'] as const
export const balancesKey = ['accounts', 'balances'] as const
export const dashboardKey = ['dashboard'] as const
// O patrimônio de hoje (I.9, docs/patrimonio.md): muda com saldos, notas, aportes e com acompanhar o caixa de uma conta.
export const netWorthKey = ['dashboard', 'net-worth'] as const
// Lançamentos que se repetem: criar ou editar uma série gera lançamentos, e lançar pode criar uma série.
export const recurrencesKey = ['recurrences'] as const
// Ativos da carteira (docs/investimentos.md, etapa 5a).
export const holdingsKey = ['holdings'] as const
// Proventos (etapa 5b): mudam com qualquer lançamento (excluir pela lista, excluir a conta).
export const payoutsKey = ['payouts'] as const
// Notas de corretagem e a carteira calculada delas (docs/investimentos.md, I.7b2). Não são dinheiro: não mexem em
// saldos nem no resumo, só umas nas outras e na carteira.
export const tradeNotesKey = ['trade-notes'] as const
export const positionsKey = ['positions'] as const
// A carteira em um ano (I.7e): muda com as notas e com os proventos.
export const portfolioKey = ['portfolio'] as const
// Avisos de ativo faltando (I.7c3): mudam com o pedido, com a nota (o aviso sai) e com o catálogo.
export const assetRequestsKey = ['asset-requests'] as const
// Eventos a conferir (I.7c2): mudam com as notas (outra posição, outros eventos) e com a conferência.
export const eventReviewsKey = ['event-reviews'] as const
// Usuário da sessão: null quando não há sessão.
export const meKey = ['auth', 'me'] as const
// Renda fixa (docs/renda-fixa.md, R.6): objetivos, aportes, saldos e evolução. Os aportes com origem mexem também em
// dinheiro (invalidateMoney); a chave é separada porque excluir só um objetivo não mexe em conta nenhuma.
export const fixedIncomeKey = ['fixed-income'] as const
// Admin dos dados de mercado (docs/admin-mercado.md, R.16): o estado das séries e as execuções. Só quem é admin consulta.
export const adminMarketKey = ['admin', 'market-data'] as const
// Admin: contagem de pessoas (docs/admin-email.md, AE.3). Uma entrada por número de dias; só números, nunca quem é.
export const adminPeopleKey = ['admin', 'people'] as const
// Admin: disparos de e-mail (docs/admin-email.md, AE.5): modelos, contagem do público, prévia e histórico. Só números e textos de exemplo.
export const adminEmailsKey = ['admin', 'emails'] as const

// O que a pessoa recebe por e-mail (docs/admin-email.md, seção 5).
export const emailPreferencesKey = ['email-preferences'] as const
