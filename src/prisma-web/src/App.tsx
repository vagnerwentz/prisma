import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppLayout } from '@/components/AppLayout'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { NotFoundPage } from '@/components/NotFoundPage'
import { PrismLogo } from '@/components/brand/PrismLogo'
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from '@/features/auth/guards'
import { SummaryPage } from '@/features/dashboard/SummaryPage'

// O resumo (tela inicial) vai no pacote principal; as demais telas são baixadas quando abertas.
const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)
const NewPasswordPage = lazy(() => import('@/features/auth/NewPasswordPage').then((m) => ({ default: m.NewPasswordPage })))
const ConfirmEmailPage = lazy(() => import('@/features/auth/ConfirmEmailPage').then((m) => ({ default: m.ConfirmEmailPage })))
const TransactionsPage = lazy(() =>
  import('@/features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })),
)
const NewTransactionPage = lazy(() =>
  import('@/features/transactions/NewTransactionPage').then((m) => ({ default: m.NewTransactionPage })),
)
const AnalysisPage = lazy(() => import('@/features/dashboard/AnalysisPage').then((m) => ({ default: m.AnalysisPage })))
const AccountsPage = lazy(() => import('@/features/accounts/AccountsPage').then((m) => ({ default: m.AccountsPage })))
const RecurrencesPage = lazy(() => import('@/features/recurrences/RecurrencesPage').then((m) => ({ default: m.RecurrencesPage })))
const InvestmentsPage = lazy(() => import('@/features/investments/InvestmentsPage').then((m) => ({ default: m.InvestmentsPage })))
const AcceptTermsPage = lazy(() => import('@/features/auth/AcceptTermsPage').then((m) => ({ default: m.AcceptTermsPage })))
const ChangePasswordPage = lazy(() =>
  import('@/features/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
)
const DeleteAccountPage = lazy(() => import('@/features/auth/DeleteAccountPage').then((m) => ({ default: m.DeleteAccountPage })))
const UnsubscribePage = lazy(() =>
  import('@/features/emailPreferences/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage })),
)
const EmailPreferencesPage = lazy(() =>
  import('@/features/emailPreferences/EmailPreferencesPage').then((m) => ({ default: m.EmailPreferencesPage })),
)
const AdminHomePage = lazy(() => import('@/features/admin/AdminHomePage').then((m) => ({ default: m.AdminHomePage })))
const AdminPage = lazy(() => import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })))
const AdminEmailsPage = lazy(() => import('@/features/admin/AdminEmailsPage').then((m) => ({ default: m.AdminEmailsPage })))
const AdminPeoplePage = lazy(() => import('@/features/admin/AdminPeoplePage').then((m) => ({ default: m.AdminPeoplePage })))
const AccountDetailPage = lazy(() =>
  import('@/features/accounts/AccountDetailPage').then((m) => ({ default: m.AccountDetailPage })),
)

// Só em desenvolvimento: abre a tela de erro de propósito, para conferir o visual
// (/dev/erro e /dev/erro?tipo=atualizacao).
const CrashOnPurpose = import.meta.env.DEV ? lazy(() => import('@/components/CrashOnPurpose')) : null

function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <PrismLogo animated className="size-12" />
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<RedirectIfAuthenticated />}>
              <Route path="/entrar" element={<LoginPage />} />
              <Route path="/cadastro" element={<RegisterPage />} />
            </Route>
            {/* O link do e-mail: abre com ou sem sessão (quem confirma entra como a conta do link). */}
            <Route path="/confirmar-email" element={<ConfirmEmailPage />} />
            {/* O link "Deixar de receber" dos e-mails de relacionamento: com ou sem sessão, o token diz de quem é. */}
            <Route path="/descadastrar" element={<UnsubscribePage />} />
            {/* Senha nova pelo e-mail: com ou sem sessão (o aviso de senha trocada leva aqui de qualquer aparelho). */}
            <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
            <Route path="/nova-senha" element={<NewPasswordPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/aceitar-termos" element={<AcceptTermsPage />} />
              <Route path="/lancar" element={<NewTransactionPage />} />
              <Route element={<AppLayout />}>
                <Route path="/" element={<SummaryPage />} />
                <Route path="/lancamentos" element={<TransactionsPage />} />
                <Route path="/analise" element={<AnalysisPage />} />
                <Route path="/contas" element={<AccountsPage />} />
                <Route path="/contas/recorrencias" element={<RecurrencesPage />} />
                <Route path="/contas/:id" element={<AccountDetailPage />} />
                <Route path="/contas/investimentos" element={<InvestmentsPage />} />
                <Route path="/preferencias-de-email" element={<EmailPreferencesPage />} />
                <Route path="/trocar-senha" element={<ChangePasswordPage />} />
                <Route path="/apagar-conta" element={<DeleteAccountPage />} />
              </Route>
              <Route element={<RequireAdmin />}>
                <Route path="/admin" element={<AdminHomePage />} />
                <Route path="/admin/mercado" element={<AdminPage />} />
                <Route path="/admin/pessoas" element={<AdminPeoplePage />} />
                <Route path="/admin/emails" element={<AdminEmailsPage />} />
              </Route>
            </Route>
            {CrashOnPurpose && <Route path="/dev/erro" element={<CrashOnPurpose />} />}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  )
}
