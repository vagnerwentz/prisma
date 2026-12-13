import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api'
import { accountEmailsNote, preferenceToast, relationshipHint, relationshipLabel } from './emailPreferences'
import { useEmailPreferences, useUpdateEmailPreferences } from './queries'

// "E-mails", pelo menu da conta (docs/admin-email.md, seção 5): o que a pessoa recebe. Os e-mails da conta não aparecem como
// escolha, porque não dá para recusá-los; o de relacionamento, sim, e voltar a receber é uma ação daqui (o link do e-mail só sabe sair).
export function EmailPreferencesPage() {
  const preferences = useEmailPreferences()
  const update = useUpdateEmailPreferences()
  const error = update.error ?? preferences.error

  const change = (receiving: boolean) =>
    update.mutate(receiving, {
      onSuccess: () => {
        const { title, description } = preferenceToast(receiving)
        toast.success(title, { description })
      },
    })

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 pt-3 pb-32">
      <nav>
        <Button asChild variant="ghost" size="sm" className="-ml-2 rounded-full text-muted-foreground">
          <Link to="/">
            <ArrowLeft />
            Resumo
          </Link>
        </Button>
      </nav>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-4xl leading-none">E-mails</h1>
        <div className="spectrum-line opacity-80" />
      </div>

      <section className="surface flex flex-col gap-5 rounded-2xl p-5">
        <p className="text-[15px] leading-relaxed">{accountEmailsNote}</p>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {error instanceof ApiError ? error.message : 'Não foi possível conectar. Tente novamente.'}
            </AlertDescription>
          </Alert>
        )}

        <div className="border-t border-border/60 pt-5">
          {preferences.isPending ? (
            <Skeleton className="h-12 w-full rounded-xl" />
          ) : (
            <label className="flex cursor-pointer items-start gap-3">
              <Checkbox
                checked={preferences.data?.relationship ?? true}
                disabled={update.isPending || preferences.isError}
                onCheckedChange={(checked) => change(checked === true)}
                className="mt-0.5"
              />
              <span className="flex flex-col gap-1">
                <span className="text-[15px] font-medium">{relationshipLabel}</span>
                <span className="text-sm text-muted-foreground">{relationshipHint}</span>
              </span>
            </label>
          )}
        </div>
      </section>
    </main>
  )
}
