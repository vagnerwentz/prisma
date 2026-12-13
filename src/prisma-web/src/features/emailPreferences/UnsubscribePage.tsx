import { Link } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AuthCard, AuthShell } from '@/features/auth/AuthShell'
import { useTokenLink } from '@/features/auth/useEmailLink'
import { ApiError } from '@/lib/api'
import { accountEmailsNote, unsubscribeView } from './emailPreferences'
import { useUnsubscribe } from './queries'

// O link "Deixar de receber este tipo de e-mail" (docs/admin-email.md, seção 5): /descadastrar#t=<token>. Abrir o link não faz nada:
// quem grava é o botão, num POST. Antivírus e pré-visualização de e-mail abrem todo link, e um GET descadastraria quem nem leu.
// Funciona com ou sem sessão; o token já diz de quem é.
export function UnsubscribePage() {
  const { token, complete } = useTokenLink()
  const unsubscribe = useUnsubscribe()
  const error = unsubscribe.error instanceof ApiError ? unsubscribe.error : null
  const view = unsubscribeView({
    hasToken: complete,
    pending: unsubscribe.isPending,
    done: unsubscribe.isSuccess,
    errorCode: error?.code,
    failed: unsubscribe.isError,
  })

  if (view === 'invalid') return <InvalidLink />

  if (view === 'done') {
    return (
      <AuthShell>
        <AuthCard title="Pronto, você não vai mais receber" description={accountEmailsNote}>
          <p className="text-sm text-muted-foreground">
            Foi sem querer? Dentro do Prisma Money, em <strong className="font-medium text-foreground">E-mails</strong>, no menu
            da conta, você volta a receber.
          </p>
          <Button asChild className="h-11 w-full rounded-xl text-base">
            <Link to="/">Abrir o Prisma Money</Link>
          </Button>
        </AuthCard>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <AuthCard
        title="Deixar de receber estes e-mails?"
        description="Você deixa de receber os lembretes e as novidades do Prisma Money, como o aviso de que sentimos sua falta."
      >
        {view === 'failed' && (
          <Alert variant="destructive">
            <AlertDescription>{error?.message ?? 'Não foi possível conectar. Tente novamente.'}</AlertDescription>
          </Alert>
        )}
        <p className="text-sm text-muted-foreground">{accountEmailsNote}</p>
        <Button
          className="h-11 w-full rounded-xl text-base"
          disabled={view === 'saving'}
          onClick={() => unsubscribe.mutate(token)}
        >
          {view === 'saving' ? 'Salvando…' : 'Deixar de receber'}
        </Button>
      </AuthCard>
      <p className="text-center text-sm text-muted-foreground">
        <Link to="/" className="font-medium text-foreground underline underline-offset-4">
          Não, voltar ao Prisma Money
        </Link>
      </p>
    </AuthShell>
  )
}

// Link cortado ou que não vale mais. A API não diz qual, para não contar nada a quem só tem o link.
function InvalidLink() {
  return (
    <AuthShell>
      <AuthCard
        title="Este link não vale mais"
        description="Para deixar de receber, entre no Prisma Money e escolha E-mails no menu da conta."
      >
        <Button asChild className="h-11 w-full rounded-xl text-base">
          <Link to="/entrar">Entrar</Link>
        </Button>
      </AuthCard>
    </AuthShell>
  )
}
