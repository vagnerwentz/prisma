// O que as telas de e-mail dizem e em que estado estão (docs/admin-email.md, seção 5). Só lógica e texto, sem React, para testar.

export type UnsubscribeView = 'invalid' | 'ask' | 'saving' | 'done' | 'failed'

type UnsubscribeInput = {
  // O link trouxe um token?
  hasToken: boolean
  pending: boolean
  done: boolean
  // Código do erro da API (`InvalidLink`), ou nada se o erro foi outro (rede, servidor).
  errorCode?: string
  failed: boolean
}

// A tela do link do e-mail: link cortado ou vencido não pergunta nada; senão pergunta, grava e confirma. Um erro que não é do link
// (rede, servidor) deixa tentar de novo.
export function unsubscribeView({ hasToken, pending, done, errorCode, failed }: UnsubscribeInput): UnsubscribeView {
  if (done) return 'done'
  if (!hasToken || errorCode === 'InvalidLink') return 'invalid'
  if (pending) return 'saving'
  return failed ? 'failed' : 'ask'
}

// O que continua chegando depois de deixar de receber: a pessoa precisa saber que a senha nova e a confirmação não somem.
export const accountEmailsNote =
  'Os e-mails da conta, como a confirmação de e-mail, a senha nova e os avisos de segurança, continuam chegando: fazem parte do serviço.'

export const relationshipLabel = 'Lembretes e novidades do Prisma Money'

export const relationshipHint =
  'Como o aviso que mandamos se você ficar um tempo sem entrar. Você também pode deixar de receber pelo link no fim do e-mail.'

// O aviso depois de mudar a escolha no menu da conta.
export function preferenceToast(receiving: boolean) {
  return receiving
    ? { title: 'Você volta a receber', description: 'Lembretes e novidades do Prisma Money.' }
    : { title: 'Você não vai mais receber', description: 'Lembretes e novidades do Prisma Money. Os e-mails da conta continuam.' }
}
