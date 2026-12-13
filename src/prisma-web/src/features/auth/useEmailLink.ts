import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

// O que vem depois do "#" dos links dos e-mails: /<tela>#u=<usuário>&t=<token> (conta) ou /<tela>#t=<token> (descadastro).
export function readFragment(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return { userId: params.get('u') ?? '', token: params.get('t') ?? '' }
}

// Os links dos e-mails (docs/email.md, 5.5): o token vem depois do "#", que o navegador não manda a servidor nenhum, e sai da barra
// de endereço assim que a tela o lê (não fica no histórico).
function useFragment() {
  const location = useLocation()
  const navigate = useNavigate()
  const [link] = useState(() => readFragment(location.hash))

  useEffect(() => {
    if (location.hash) navigate(location.pathname, { replace: true })
  }, [location.hash, location.pathname, navigate])

  return link
}

// Os links da conta (confirmar o e-mail, senha nova): pessoa e token.
export function useEmailLink() {
  const link = useFragment()
  return { ...link, complete: !!link.userId && !!link.token }
}

// O link do descadastro (docs/admin-email.md, seção 5): só o token, que já diz de quem é.
export function useTokenLink() {
  const { token } = useFragment()
  return { token, complete: !!token }
}
