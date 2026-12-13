# Admin: pessoas inativas e e-mail em massa (AE)

Conversa do dono com o assistente em 2026-10-29. **Estão feitas a AE.1 (último acesso), a AE.2 (contagem, API), a AE.3 (o admin como
entrada e a tela de Pessoas), a AE.4 (o mecanismo de disparos, no backend), a AE.5 (a tela dos disparos), a AE.6 (o descadastro) e a
AE.7 (a liberação do "sentimos sua falta")**, estas duas depois de o dono decidir a base legal (2026-11-04: **legítimo interesse**, seção
5). Os dois modelos (`confirm-reminder` e `miss-you`) podem ser usados. O que já existe e se reaproveita: a política `Admin`
(`docs/admin-mercado.md`), a fila `outbox_emails` com o Resend (`docs/email.md`) e o `EmailLayout` com a prévia
(`EmailPreviewTests`).

## 1. Ideia

O dono quer, pelo admin, achar quem não entra há algum tempo e mandar um e-mail ("faz tempo que você não aparece"), vendo
antes como o e-mail fica. Os dias de inatividade são escolhidos por ele a cada uso, não fixos.

## 2. Último acesso (AE.1, feita)

**Por que não só no login.** O cookie é persistente: quem usa o app todo dia por semanas nunca passa pelo login. Um
carimbo no login mostraria essa pessoa como "sumida" e ela receberia o e-mail de quem faz tempo que não entra.

**Como funciona.** `AppUser.LastSeenAt` (`users.last_seen_at`, UTC, vazio até o primeiro pedido). O `LastSeenStamper`
(`Infrastructure/Auth/LastSeen.cs`), ligado por `UseLastSeen` logo depois da autenticação, carimba no **primeiro pedido
autenticado de cada dia civil em São Paulo**:

```sql
UPDATE users SET last_seen_at = <agora>
WHERE id = <pessoa> AND (last_seen_at IS NULL OR last_seen_at < <início do dia em São Paulo, em UTC>)
```

- **Precisão de um dia, de propósito.** A pergunta é "há quantos dias não entra". O dia é o de São Paulo
  (`IClock.Today`, `SaoPauloTime.StartOf`), nunca o de UTC: um pedido às 23h30 de lá não cai no dia seguinte.
- **Um UPDATE só, sem carregar a entidade.** Não mexe em `UpdatedAt` nem no token de concorrência; dois pedidos ao mesmo
  tempo não brigam (o segundo não encontra linha a mudar). Conta apagada em outro aparelho: zero linhas.
- **Memória do dia (`ILastSeenCache`).** Evita o UPDATE em todo pedido. Hoje é a memória do processo
  (`InMemoryLastSeenCache`): é só otimização, a fonte da verdade é o UPDATE condicional, então reinício, deploy ou uma
  segunda instância custam um UPDATE a mais por pessoa e por dia, nunca um valor errado. **Redis não entrou** (decisão do
  dono, 2026-10-29): serviço a mais para vigiar e ponto de falha em todo pedido, para poupar um UPDATE barato. A interface é
  assíncrona (`ValueTask`) para que, se um dia houver Redis por outro motivo (rate limit distribuído, por exemplo), trocar
  seja registrar outra classe.
- **Falhar não derruba o pedido.** Exceção ao carimbar vira o aviso `LastSeenStampFailed` (2015) e o pedido segue. A
  memória só guarda o dia depois de gravar, então a falha tenta de novo no pedido seguinte.
- **O que conta como acesso.** Qualquer pedido à API com sessão válida, inclusive a consulta do sino que volta ao
  servidor quando a aba ganha o foco: aba aberta é uso. O login em si não carimba (a sessão só existe a partir do pedido
  seguinte, que é imediato). Pedido sem sessão ou com sessão inválida (selo de segurança trocado) não carimba.
- **Contas de antes da coluna.** A migration carimba com o instante dela quem já confirmou o e-mail ("visto no máximo
  até aqui"), para ninguém parecer sumido antes de o primeiro pedido carimbar de verdade. Quem nunca confirmou fica vazio:
  vazio quer dizer "nunca usou o app". Por isso, **uma campanha de inativos só é confiável a partir de N dias depois do
  deploy** (N = os dias escolhidos).
- **Privacidade.** Dado pessoal novo (atividade). Vai na cópia dos dados (`ultimoAcessoEm`, `ops/privacy/export-user.sql`),
  sai junto com a conta (é coluna de `users`) e não entra em log. **Decisão do dono (2026-10-30):** não citar na
  política de privacidade; a versão fica como está (citar subiria a versão e pediria novo aceite de todos). Volta a ser
  assunto na revisão jurídica (A.2) e, de qualquer forma, antes de usar o dado em e-mail de relacionamento (seção 4).
  **Revisto em 2026-11-04 (AE.7):** com o último acesso passando a decidir quem recebe o "sentimos sua falta", ele **entra na política**
  (seções 3.1 e 3.3), na versão **v1.1** da política (seção 5.8).

Consultas prontas: `docs/consultas-saude.md`, seção 2.

## 2.1 Logs (padrão do projeto, `CLAUDE.md` seção 6)

Todo evento é declarado em `Infrastructure/Logging/AppLog.cs` com `[LoggerMessage]`, mensagem em inglês, só ids e tipos
(o teste de arquitetura recusa parâmetro com nome sensível). Faixa 2xxx (acesso).

| Evento | Nível | Quando | Campos |
|---|---|---|---|
| `LastSeenStampFailed` (2015) | Warning | o carimbo do último acesso falhou (banco lento, coluna ausente); o pedido segue | `exception`; `userId` pelo escopo |
| `UserSummaryRequested` (2016) | Information | um admin consultou `GET /admin/users/summary` com `days` válido | `userId` de quem pediu, `days` |
| `EmailCampaignSent` (5009) | Information | um disparo foi para a fila (3.3) | `campaignId`, `kind`, `userId` de quem pediu, `recipients`, `days` |
| `EmailCampaignRefused` (5010) | Warning | uma trava recusou o disparo | `kind`, `userId`, `code` (`NoRecipients`, `TooManyRecipients`, `AudienceChanged`; `UnsubscribeRequired` só se o descadastro for tirado do ar) |
| `EmailTestSent` (5011) / `EmailTestFailed` (5012) | Information / Warning | o "enviar teste para mim" saiu / o fornecedor não aceitou | `kind`, `userId` (e `reason`, um código curto, na falha) |
| `EmailOptedOut` (5013) | Information | a pessoa deixou de receber o e-mail de relacionamento (só a recusa **nova**; repetir não loga) | `userId`, `category`, `source` (`Link`, `OneClick`, `Account`) |
| `EmailOptedIn` (5014) | Information | a pessoa voltou a receber, pelo menu da conta | `userId`, `category` |
| `EmailUnsubscribeRejected` (5015) | Warning | o link de descadastro não é nosso (cortado, mexido, de outra chave) | `reason` (`MissingToken`, `InvalidToken`); nunca o token |
| `EmailSkippedOptedOut` (5016) | Information | a fila deixou de enviar um e-mail porque a pessoa recusou depois de ele entrar na fila | `outboxId`, `kind` |

- **Por que o carimbo que dá certo não loga:** seria uma linha por pessoa por dia (o nível Information é "o que se quer contar", e
  isso já está no banco, em `last_seen_at`). Só a falha, que é o que alguém precisa investigar, vira linha.
- **Por que a contagem loga quem pediu, e não o resultado:** é o mesmo rastro do disparo do admin de mercado
  (`MarketDataSyncRequested`): quem usou uma superfície de admin fica só no log. Os números devolvidos não vão junto (a resposta
  já os tem), e um pedido recusado (`days` fora de 1 a 365, ou quem não é admin) não gera o evento: a linha da requisição
  (`RequestFinished`, com o 400 ou o 403) já o registra.
- Testes: `LastSeenTests` (a falha vira o aviso, com o `userId`, e o pedido segue) e `AdminUsersApiTests` (o evento leva o
  `userId` e o `days`, não leva os números, e não sai em pedido recusado). Provados com mutações (sem o log, id errado, log antes
  de validar).

## 3. Desenho original (histórico; o que foi feito está nas seções 3.1 a 3.4 e 5)

Ordem proposta, cada passo útil sozinho:

1. **Contagens no admin (AE.2 a API e AE.3 a tela, feitas).** Só números, nunca a lista de pessoas. Logs do Railway não servem
   para isso (expiram e são eventos, não estado); o banco é a fonte. Ver a seção 3.1.
2. **Descadastro (AE.6, feita; seção 5).** Preferência por pessoa gravada **no Prisma** (não nos *Audiences* do Resend, que copiariam a lista de
   e-mails para fora e deixariam a preferência longe do apagar-conta e da cópia dos dados). Link com token assinado, sem
   exigir login, e os cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post` (um clique) no envio; confirmar na hora de
   implementar que a API do Resend aceita cabeçalhos próprios. E-mail de conta (senha, confirmação) nunca é bloqueado
   pela preferência. Obrigatório se a base legal for legítimo interesse (direito de oposição, LGPD art. 18, § 2º).
3. **Segmentos com contagem.** "Sem acesso há N dias" (N escolhido pelo dono), "cadastrou e nunca usou", "não confirmou
   o e-mail". A tela mostra **quantas pessoas**, não quem.
4. **Campanha com prévia.** Modelos fixos com poucos campos editáveis (assunto e um parágrafo), no `EmailLayout`; prévia
   em claro e escuro, estreito e largo; "enviar teste para mim".
5. **Disparo real**, manual, com confirmação ("enviar para 12 pessoas?"), teto de destinatários, limite de taxa, ninguém
   recebe a mesma campanha duas vezes, prioridade abaixo dos e-mails de conta na fila (cota do Resend) e histórico das
   campanhas (como o `market_sync_runs`). Log só com ids.
6. **Depois, se houver volume:** webhook do Resend (devolvido, marcado como spam) para parar de enviar a quem reclamou.

### 3.1 A contagem (AE.2)

`GET /admin/users/summary?days=N`, na política `Admin` (a regra do teste que recusa rota `/admin` sem ela vale).

- **N é do dono**, de 1 a 365 (padrão 30). Primeiro pensei em janelas fixas de 7, 30 e 90 dias; a decisão foi um número só,
  porque responde exatamente ao que se quer ver e deixa a API menor. Os atalhos de 7, 30 e 90 existirão só na tela, preenchendo
  o campo (AE.3).
- **Resposta:** `days`, `accounts`, `confirmed`, `unconfirmed`, `active`, `inactive`, `neverUsed`. Só números.
- **Regra (`ActivityWindow`, no domínio):** dias civis de São Paulo entre o último acesso e hoje. **Ativa** = vista há menos de
  N dias; **inativa** = há N dias ou mais; **nunca usou** = confirmou o e-mail e não tem acesso gravado. Não há buraco entre as
  duas metades, então vale `active + inactive + neverUsed = confirmed`, para qualquer N (a invariante é teste). Só entram
  contas com o e-mail confirmado: quem não confirmou não pôde usar o app.
- **No SQL**, o corte é um instante só (`ActivityWindow.ActiveSince`: o começo, em São Paulo, do dia de N−1 dias atrás),
  comparado com `last_seen_at`; o banco não converte o fuso de cada linha. Uma propriedade em CsCheck garante que isso dá o
  mesmo resultado que contar os dias civis.
- **O mesmo N serve ao segmento do e-mail de quem não entra** (item 3 acima): "inativos há N dias" é exatamente o `inactive`
  daqui, no mesmo código, então a contagem que o dono vê e a lista que o disparo usaria nunca divergem.
- **Aviso na tela (AE.3):** contas de antes do registro de acesso foram carimbadas pela migration (seção 2); o filtro só é
  confiável N dias depois do deploy.

### 3.2 O admin como entrada (AE.3, feita)

O `/admin` era a tela de dados de mercado. Com mais de uma área, virou uma página de entrada com um cartão por área, e cada área
ganhou a própria rota: `/admin/mercado` e `/admin/pessoas`. O menu da conta tem uma só entrada, "Administração". Mais áreas
(campanhas, fila de e-mails) entram como novos cartões em `AdminHomePage`, sem mexer no resto. Cada área leva o "voltar" para a
entrada (`AdminBack`).

**Tela de Pessoas.** Um campo "Dias sem acesso" (1 a 365, validado na tela antes de consultar; o servidor continua decidindo) com
os atalhos 7, 30 e 90, que só preenchem o campo; a consulta espera 300 ms sem digitar. O número grande é quem está sem acesso há N
dias ou mais; abaixo, quem acessou nos últimos N dias, quem confirmou o e-mail e nunca usou, quem ainda não confirmou e o total de
contas, e o aviso de que o filtro só é confiável N dias depois do deploy. Trocar o número mantém a contagem anterior esmaecida;
com o campo inválido a contagem some (a anterior seria de outro N).

### 3.3 Disparos de e-mail (AE.4, o mecanismo; a tela é a AE.5, seção 3.4)

Pedido do dono (2026-10-31): não um botão que reenvia a confirmação, e sim um mecanismo para **várias formas de disparo** (confirmação
de quem travou, "sentimos sua falta", novidades). Cada disparo é a combinação de **um modelo** (qual e-mail) e **um público** (a quem
vai), e reaproveita tudo o que já existia: `EmailKind` + `IEmailComposer`, a fila `outbox_emails`, o `EmailLayout`, a prévia e a
regra de "N dias" (`ActivityWindow`).

| Modelo (`code`) | `EmailKind` | Categoria | Público | Intervalo entre disparos |
|---|---|---|---|---|
| `confirm-reminder` "Falta confirmar o e-mail" | `ConfirmEmailReminder` | **Conta** | não confirmou o e-mail há N dias ou mais (padrão 3) | uma vez por conta, para sempre |
| `miss-you` "Sentimos sua falta" | `MissYou` | **Relacionamento** | confirmou, está sem acesso há N dias ou mais (padrão 30) e **não recusou** o e-mail (seção 5) | 30 dias |

**Modelo novo** é: uma linha no `EmailCampaignCatalog`, o texto (`CampaignEmails`) e o montador (`IEmailComposer`). Nada mais muda.

**A API** (`/admin/emails`, política `Admin`, `src/Prisma.Api/Http/admin-email.http`):

| Rota | O que faz |
|---|---|
| `GET /templates` | os modelos, e se cada um pode sair agora (`sendable`, `blockedCode`) |
| `GET /audience?template=&days=` | quantas pessoas estão no público agora (`count`) e o teto por disparo (`cap`); só a contagem |
| `POST /preview` | o e-mail com dados de exemplo (assunto, HTML pronto e texto); nunca uma pessoa de verdade nem um token que valha; vale para modelo bloqueado |
| `POST /test` | o e-mail de exemplo **só para o endereço do próprio admin**, com o assunto `[Teste] …`; sai na hora pelo transporte, sem fila e sem contar como disparo; 502 `SendFailed` se o fornecedor recusar |
| `POST /send` | o disparo: `{ template, days, expectedCount, clientRequestId }` |
| `GET /campaigns` | o histórico (modelo, dias, quantas pessoas, quando), sem dado de pessoa |

**As travas do `POST /send`** (a regra é `CampaignGuard`, no domínio, na ordem em que o dono as encontra):

1. **Categoria.** Modelo de **relacionamento** é opcional para a pessoa e **só sai com o descadastro** (`UnsubscribeRequired`). A trava é
   de código, não de cuidado (`CampaignGuard` com `EmailCampaignCatalog.UnsubscribeAvailable`, verdadeiro desde a AE.7), e há uma segunda
   no envio: a fila recusa um e-mail de relacionamento montado sem o cabeçalho de descadastro (seção 5.5). E-mail **de conta** (a
   confirmação) é parte do serviço contratado e não depende disso.
2. **Alguém no público** (`NoRecipients`) e **dentro do teto** (`TooManyRecipients`; padrão 50, `Email:Campaigns:MaxRecipients`):
   passou do teto, o envio é **recusado**, nunca cortado. O teto vem da cota do fornecedor (o plano gratuito do Resend: 100 por dia).
3. **A contagem que o dono viu** (`expectedCount`): se o público mudou entre olhar e enviar, é `409 AudienceChanged`, e nada sai.
4. **Ninguém duas vezes.** `email_campaign_recipients` (uma linha por pessoa e disparo) guarda quem recebeu cada modelo, e o público
   de um modelo exclui quem já recebeu: sempre (uma vez por conta) ou dentro do intervalo (`CampaignCooldown`). A fila apaga as linhas
   depois de 30 dias, então o registro de quem recebeu precisa de tabela própria; ela leva `user_id` com cascata, e sai com a conta.
5. **O mesmo pedido, uma vez.** `clientRequestId` é único em `email_campaigns`: repetir o pedido (toque duplo, nova tentativa)
   devolve o disparo que já existe, sem enfileirar de novo. A mesma chave para outro modelo é `409 RequestIdReused`.
6. **Um disparo por vez de cada modelo.** Um lock do Postgres por modelo (`pg_advisory_xact_lock`) serializa dois disparos do mesmo
   modelo: o segundo espera o primeiro gravar quem recebeu e, ao olhar o público, já não os vê. Disparo, destinatários e e-mails da
   fila entram numa **transação só**: ou tudo, ou nada.
7. **Limite por pessoa de quem pede.** Teste e disparo dividem `admin-email` (6 por minuto, `RateLimiting:AdminEmail:PermitLimit`).

**Escalonamento.** Cada e-mail do disparo entra na fila com a primeira tentativa adiada (`Email:Campaigns:StaggerSeconds`, padrão
5 s, um depois do outro). A fila é ordenada por `NextAttemptAt`, então o e-mail de senha ou de confirmação de outra pessoa, pedido no
meio de um disparo, passa à frente, e a cota do fornecedor não estoura de uma vez. O disparo **não usa** o `EmailQueue` (o limite de
5 por dia e 1 por minuto por pessoa e tipo é de quem pede um e-mail de conta para si): os tipos novos têm o próprio limite, e o
reenvio normal da confirmação não é consumido por um lembrete.

**Na hora do envio** o montador confere de novo: o lembrete de confirmação não sai para quem confirmou entre o pedido e o envio
(`Skipped`), e o "sentimos sua falta" não sai para quem voltou depois de entrar na fila (`LastSeenAt` depois do pedido) **nem para quem
recusou o e-mail nesse meio-tempo** (a fila confere a recusa antes de montar, seção 5.5). O link de
confirmação do lembrete é novo (token gerado na hora, vale 3 dias), como o do cadastro.

**Quem é "travou".** Conta sem o e-mail confirmado há N dias ou mais (dias civis de São Paulo, a regra de `ActivityWindow`). Quem nunca
confirmou e tem N dias recebe **um** lembrete na vida da conta; limpar contas nunca confirmadas é outra etapa (S.3 do `PLAN.md`).

**Logs** (seção 2.1): `EmailCampaignSent`, `EmailCampaignRefused` e `EmailTestSent`/`EmailTestFailed` (e, do descadastro, `EmailOptedOut`,
`EmailOptedIn`, `EmailUnsubscribeRejected` e `EmailSkippedOptedOut`); nunca endereço, assunto, texto nem o link.

Outros fluxos de admin que surgiram: aviso de manutenção ou de mudança nos termos, ver e-mails parados na fila, abrir e fechar o
cadastro sem o Railway.

## 3.4 A tela dos disparos (AE.5, feita) e os passos seguintes

`/admin/emails`, o cartão "E-mails" da entrada do admin. De cima para baixo:

1. **Qual e-mail.** Um cartão por modelo, com o nome, a categoria ("E-mail de conta" ou "De relacionamento") e a descrição. Um modelo
   que a API diga que não pode sair (`sendable` falso) leva um cadeado e "Só prévia e teste por enquanto."; hoje os dois saem, e o
   mecanismo fica para um modelo novo que precise ser bloqueado.
2. **Para quem.** O campo de dias (1 a 365, validado antes de consultar, com espera de 300 ms) e atalhos do modelo (3, 7 e 14 para a
   confirmação; 30, 60 e 90 para o "sentimos sua falta"), que só preenchem o campo. Abaixo, o número de pessoas do público, a frase
   do público com o N escolhido e o teto por disparo. Trocar o número mantém a contagem anterior esmaecida; com o campo inválido
   ela some.
3. **Como fica.** O assunto e o e-mail com dados de exemplo, num `iframe` com `sandbox` vazio (sem scripts, sem sair da página).
   Funciona também para um modelo bloqueado. No "sentimos sua falta", o link do rodapé da prévia é um exemplo, sem validade.
4. **Enviar.** "Enviar teste para mim" (sai na hora, só para o seu endereço) e "Enviar para N pessoas". O segundo abre uma confirmação
   ("Enviar "…" para N pessoas? Depois de enviado, não dá para desfazer.") que **trava a contagem que você viu** e uma chave de pedido
   (`clientRequestId`) estável: se o público mudar enquanto a confirmação está aberta, ela fecha; se mudar depois do toque, o servidor
   recusa (409) e a tela mostra o motivo e a contagem nova (inclusive quando alguém acabou de recusar o e-mail). O botão só vale com o
   modelo liberado, dias válidos e público entre 1 e o teto, e diz por que não quando não vale. O "teste para mim" do "sentimos sua
   falta" leva o **seu** link de descadastro, de verdade (seção 5.9).
5. **Últimos disparos.** Modelo, dias, quantas pessoas e a hora (São Paulo). Nenhum dado de pessoa.

O disparo não tem como ser desfeito depois de enviado; o e-mail sai aos poucos, nos minutos seguintes (escalonado na fila). Quem
recebe nunca aparece na tela, só quantos.

Passos seguintes: a AE.6 (descadastro) e a AE.7 (liberar o "sentimos sua falta") estão feitas, na seção 5.

## 4. Em aberto (decisão do dono)

- ~~Base legal do e-mail de inativos~~ **Decidido (2026-11-04): legítimo interesse**, com a avaliação em `.lgpd/legitimate-interest.md` (seção 3).
- ~~Redação da política para o e-mail de relacionamento~~ **Feita e decidida (2026-11-04)**: seções 3.1, 3.3, 5 e 7 e o histórico de versões, na **v1.1**.
- ~~Disparo manual ou automático~~ **Decidido: sempre manual** (AE.4): o dono vê a contagem, a prévia e confirma cada envio; nada sai sozinho a quem passar do prazo.
- Quantas pessoas existem hoje: se forem poucas, uma consulta SQL e um envio manual podem bastar por um tempo.

## 5. Descadastro e o "sentimos sua falta" (AE.6 e AE.7, feitas)

**Decisão do dono (2026-11-04):** a base legal do e-mail de relacionamento é o **legítimo interesse** (LGPD, art. 7º, IX, e art. 10), não o
consentimento. O e-mail vai a todas as contas confirmadas que ficaram N dias sem entrar, sem aceite novo, e o descadastro é o **direito
de oposição** (art. 18, § 2º). O sistema é pequeno e manual; o que a lei pede nesse caso é pouco e foi feito: o motivo no e-mail, a saída em
um clique, a recusa respeitada na hora, e a política dizendo isso. Avaliação em `.lgpd/legitimate-interest.md` (seção 3, fora do git),
registro em `.lgpd/ropa.md` (operação 8), política em `src/prisma-web/src/legal/privacy-policy.md` (seções 3.1, 3.3, 5 e 7).

### 5.1 O que se pode recusar

| Categoria (`CampaignCategory`) | Exemplos | A pessoa recusa? |
|---|---|---|
| `Account` | confirmação de e-mail, lembrete de confirmação, senha nova, aviso de senha trocada, aviso de cadastro repetido | **Não.** É o serviço que ela pediu. Nunca leva link de descadastro nem cabeçalho |
| `Relationship` | "sentimos sua falta" (`MissYou`) | **Sim**, a qualquer momento |

A regra mora num lugar só: `CampaignCategory.CanOptOut()` (domínio) e `EmailKinds.CategoryOf(kind)` (qual categoria é cada tipo; um tipo novo
que ninguém classificou quebra `EmailKindsTests`). Categoria nova só se cria com e-mail real que precise dela: hoje há uma escolha só.

### 5.2 Onde fica a preferência

`email_opt_outs` (`EmailOptOut`, `OptOutSource`): chave (`user_id`, `category`), `source` (`Link`, `OneClick` ou `Account`: por onde a pessoa saiu) e
`created_at`. **Só as recusas são gravadas:** sem linha, a pessoa recebe. Cascata a partir de `users` (sai com a conta, conferido por
`AccountDeletionTests`) e entra na cópia dos dados (`recusasDeEmail`, `ops/privacy/export-user.sql`). Tabela sem dono (`AppDbContext.GlobalTables`),
como `email_campaign_recipients`: o pedido do cliente de e-mail chega sem sessão, então não há dono para o filtro, e a pessoa só mexe na
própria linha (o menu usa o `currentUser`).

Tudo passa pelo serviço `EmailOptOuts` (`Infrastructure/Email`): `IsOptedOutAsync`, `OptOutAsync` e `OptInAsync`. **Recusar é idempotente e não
depende de a conta existir:** `INSERT … SELECT … FROM users WHERE id = … ON CONFLICT DO NOTHING`, uma instrução só. Dois toques, ou o cliente de
e-mail repetindo o POST, dão a mesma linha com o mesmo instante; a conta que já foi apagada grava nada e responde igual.

### 5.3 O token do link (`UnsubscribeLinks`)

**Sem estado e sem tabela.** O token é `<pessoa>|<categoria>` cifrado e assinado pelo **Data Protection**, com as mesmas chaves do cookie (no Postgres,
dentro do backup), num propósito próprio e versionado (`Prisma.EmailUnsubscribe.v1`; subir para v2 invalida todos os links já enviados, se um dia for
preciso). Sai em base64url (serve ao fragmento e à query). Decisões:

- **Sem prazo.** A pessoa abre um e-mail antigo meses depois e precisa conseguir sair.
- **Sem "uso único".** O cliente de e-mail pode repetir o POST, e recusar duas vezes é a mesma recusa.
- **Sem `SecurityStamp` nem e-mail dentro.** Trocar a senha ou o e-mail não pode matar o link.
- **O que o token permite:** só deixar **aquela pessoa** de fora **daquela categoria**. Não lê dado nenhum, e voltar a receber exige a conta logada.
- **Não revela quem é** (cifrado), e um token de outra finalidade (senha nova, cookie), de outra chave, mexido ou de categoria de conta é recusado
  (`UnsubscribeLinksTests`). O token **nunca é gravado**: nasce na hora do envio, no montador, como os links de conta.

Rejeitei uma tabela de tokens com hash, `ExpiresAt` e `UsedAt` (a proposta que analisamos): o "uso único" contradiz a idempotência, o prazo contradiz o
"abrir meses depois", e cada e-mail criaria uma linha que ninguém limparia.

### 5.4 O link e a página

Cada e-mail de relacionamento leva **dois endereços do mesmo token**:

| Onde | Endereço | Quem usa |
|---|---|---|
| Rodapé do e-mail | `/descadastrar#t=<token>` (a página) | a pessoa; o token vai depois do `#`, fora de log e de Referer, como nos links de conta (`useTokenLink`) |
| Cabeçalho `List-Unsubscribe` | `<…/api/email/unsubscribe?t=<token>>` | o botão "cancelar inscrição" do Gmail, Yahoo e Apple Mail |

**`POST /email/unsubscribe?t=…`** (`UnsubscribeEmail`; anônimo, sem sessão, sem CSRF): `200 { optedOut: true }`, ou `400 InvalidLink`. **Nunca GET**:
antivírus e pré-visualização de e-mail abrem todo link, e um GET descadastraria quem nem leu (um GET dá 405; `EmailUnsubscribeApiTests`). A página
`/descadastrar` **não grava ao abrir**: mostra "Deixar de receber estes e-mails?" e o botão faz o POST. Se o POST vem com o corpo
`List-Unsubscribe=One-Click` (RFC 8058, seção 3.1), a origem gravada é `OneClick`; senão, `Link`. Resposta igual para token válido de conta que já não
existe (não conta quem tem conta) e **sem redirecionar** (o cliente de e-mail não segue). O limite é próprio e folgado (`email-unsubscribe`, 120 por
minuto por IP, `RateLimiting:EmailUnsubscribe:PermitLimit`): os provedores de e-mail chegam de poucos servidores que atendem milhares de pessoas, e o
limite das telas de entrada (5 por minuto) recusaria gente de verdade. O token na query do POST pode aparecer no log de acesso do Railway (a RFC exige
a identificação no endereço); o dano é só "deixar a pessoa sem o e-mail", e o log do app guarda a rota modelo.

A página abre **com ou sem sessão**. Depois de sair, diz que os e-mails da conta continuam e onde voltar ("E-mails", no menu da conta). Link cortado ou
que não vale: "Este link não vale mais" e o caminho pelo menu da conta.

### 5.5 Onde a recusa é respeitada (três camadas)

1. **O público.** `CampaignAudienceQuery` exclui quem recusou (só para categoria que `CanOptOut`): a contagem que o dono confirma já não conta essas
   pessoas, e quem recusa entre ver a contagem e enviar faz o envio responder `409 AudienceChanged`.
2. **O envio.** A fila escalona os e-mails (5 s um do outro), então um e-mail pode esperar minutos. O `EmailOutboxProcessor` confere a recusa **na hora de
   enviar**, antes de montar: quem saiu nesse meio-tempo recebe nada, e o e-mail vira `Skipped` (não é falha; log `EmailSkippedOptedOut`).
3. **O próprio e-mail.** `EmailKinds.LacksUnsubscribe`: um e-mail de relacionamento montado **sem** o cabeçalho `List-Unsubscribe` não sai (`missing_unsubscribe`,
   `Failed`). Um montador novo que esquecesse o descadastro falha alto, em vez de mandar o e-mail sem ele.

Quem recusou o de relacionamento **continua recebendo os de conta**: senha nova, confirmação e avisos de segurança (`EmailUnsubscribeApiTests`).

### 5.6 O e-mail e o Resend

- **Rodapé** (`EmailTemplate.Unsubscribe`, `EmailLayout`): "Você recebe este e-mail porque tem uma conta no Prisma Money." e o link "Deixar de receber este tipo
  de e-mail", no HTML e no texto. O motivo é verdadeiro para o legítimo interesse; **não diz "porque você aceitou"** (um teste confere).
- **Cabeçalhos** (RFC 8058): `List-Unsubscribe: <https://…/api/email/unsubscribe?t=…>` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, sempre os dois
  juntos, só nos e-mails de relacionamento (o Gmail mostraria "cancelar inscrição" numa senha nova). O `EmailLayout.Render` os produz com o rodapé, e o
  `EmailContent`/`EmailMessage` ganharam `Headers`.
- **Resend:** o `POST /emails` aceita o objeto `headers` e **não** cria o `List-Unsubscribe` sozinho (isso é dos *Broadcasts*): o `ResendEmailTransport`
  manda `headers` quando há (e nem a chave quando não há). O `FolderEmailTransport` (desenvolvimento) mostra os cabeçalhos no topo do `.html`.
- **Não usamos Audiences nem Topics do Resend.** Eles exigem copiar o e-mail de todos para lá, deixam a preferência fora do "apagar conta" e da cópia dos
  dados (LGPD, art. 18), a documentação deles os descreve para Broadcasts e Contacts (não para o `/emails`), e criariam duas fontes da verdade. O Resend é só o
  transporte; se um dia houver Broadcasts, o descadastro dos dois tem de ser unificado.
- **A conferir na produção (não dá para provar sem o Gmail):** que o Resend assina `List-Unsubscribe` no DKIM (a RFC 8058 exige). Mande o teste do admin
  ("Enviar teste para mim") a um Gmail, abra "Mostrar original" e veja `dkim=pass` e os dois cabeçalhos; e confira que o botão "cancelar inscrição" aparece.
  Para volume pequeno o Gmail nem o exige (a regra vale a partir de 5 mil por dia), mas o botão protege a reputação do domínio dos e-mails de conta.

### 5.7 O menu da conta

`/preferencias-de-email` ("E-mails", no menu da conta): uma caixa "Lembretes e novidades do Prisma Money", marcada se a pessoa recebe. `GET` e `PUT
/email/preferences` (`GetEmailPreferences`, `UpdateEmailPreferences`; exigem sessão). **Voltar a receber só existe aqui**, com a pessoa logada: o link do
e-mail só sabe sair, e nada reativa sozinho (nem entrar de novo no app). Os e-mails de conta aparecem só como um aviso de que "continuam chegando": não
são escolha.

### 5.8 LGPD, em uma página

- **Base legal:** legítimo interesse (avaliação em `.lgpd/legitimate-interest.md`, seção 3). Vale **enquanto** o e-mail for esse convite ocasional, manual,
  sem propaganda e com a saída fácil. Se virar propaganda, novidade comercial ou envio automático, pede consentimento e análise nova.
- **Política: v1.1** (2026-11-04; seções 3.1, 3.3, 5 e 7 e o histórico). O e-mail é uma **nova finalidade**, e a política (seção 11) promete avisar no app **antes** de valer:
  por isso a versão subiu (`LegalTerms.PrivacyVersion` e o cabeçalho do `privacy-policy.md`, que um teste liga), e quem aceitou a v1.0 vê a tela de aceite ao entrar. É a
  tela de aceite que cumpre o aviso; **mande o primeiro "sentimos sua falta" só depois do deploy**. O texto não depende de consentimento (a base é o legítimo interesse):
  a tela é aviso, e a recusa do e-mail continua valendo igual.
- **Direito de oposição (art. 18, § 2º):** atendido na hora, sem justificar. A recusa fica enquanto a conta existir e sai com ela (a prova de que se
  respeitou o pedido é o próprio registro, e o `EmailOptedOut` no log).
- **Dado mínimo:** o e-mail usa só o endereço e a data do último acesso; nada do que a pessoa registrou no app.

### 5.9 Como testar o fluxo inteiro na sua máquina

Pré-requisitos: Postgres no ar (`docker compose up -d`), a migration `AddEmailOptOuts` aplicada (`dotnet ef database update -p src/Prisma.Api -s src/Prisma.Api`),
a API (`dotnet run --project src/Prisma.Api`, perfil `https`) e o front (`cd src/prisma-web && npm run dev`). Em desenvolvimento o e-mail **não sai**: vira
`.html` em `src/Prisma.Api/.dev-emails/` (a pasta fica fora do git).

1. **Duas contas inativas.** Crie duas contas pelo cadastro, confirme os e-mails pelos `.html` da pasta e, no banco, deixe as duas sem acesso há 60 dias:
   `docker exec prisma-postgres-1 psql -U prisma -d prisma -c "UPDATE users SET last_seen_at = now() - interval '60 days' WHERE email IN ('a@x.com','b@x.com')"`
   (use a sua conta de admin, `Admin__Emails__0`, para os passos 2 e 3, e nunca contas de pessoas de verdade).
2. **Ver o e-mail.** Em `/admin/emails`, escolha "Sentimos sua falta", 30 dias: a contagem é 2. A prévia mostra o rodapé. "Enviar teste para mim" grava o
   `.html` com **o seu** link e o cabeçalho `List-Unsubscribe` no topo.
3. **Disparar.** "Enviar para 2 pessoas" e confirme. Em ~10 s há dois `.html` novos (um por pessoa), com o rodapé "Você recebe este e-mail porque tem uma conta…" e
   os cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post`.
4. **A página.** Abra o link do rodapé (`/descadastrar#t=…`; em desenvolvimento aponta para `localhost:5173`): a página **pergunta, não grava**. Toque em
   "Deixar de receber": "Pronto, você não vai mais receber". No banco: `SELECT * FROM email_opt_outs` mostra a linha, com `source = Link`.
5. **O clique do cliente de e-mail.** Pegue o endereço do `List-Unsubscribe` do outro `.html` e rode, sem cookie:
   `curl -sk -X POST -d 'List-Unsubscribe=One-Click' 'https://localhost:7153/api/email/unsubscribe?t=<token>'` → `{"optedOut":true}`, e a linha fica com
   `source = OneClick`. Um `GET` no mesmo endereço **não** descadastra (405).
6. **O público.** Volte a `/admin/emails`: a contagem do "sentimos sua falta" caiu (as duas pessoas saíram, e quem já recebeu fica fora por 30 dias de qualquer jeito).
7. **Voltar a receber.** Entre como uma das pessoas, abra o avatar → **E-mails**: a caixa está **desmarcada**. Marque: aparece "Você volta a receber", e a linha sai de
   `email_opt_outs`. É o único jeito de voltar.
8. **O que não some.** Recusado o de relacionamento, "Esqueci a senha" dessa pessoa ainda gera o e-mail de senha nova, **sem** rodapé de descadastro.
9. **Os logs** (terminal da API): `EmailOptedOut` (com `userId`, `category` e `source`), `EmailOptedIn`, e, se tentar um token mexido, `EmailUnsubscribeRejected`.
   Nenhum mostra endereço nem link.

### 5.10 Testes

- Domínio: `CampaignCategoryTests` (só o de relacionamento se recusa).
- Token: `UnsubscribeLinksTests` (ida e volta, base64url, sem prazo, mexido, lixo, outro propósito, outra chave, categoria de conta, formato errado, links).
- E-mail: `EmailKindsTests` (categoria de cada tipo; a fila recusa relacionamento sem o cabeçalho), `EmailLayoutUnsubscribeTests` (rodapé, cabeçalhos, nada em e-mail
  de conta, nada de "aceitou"), `ResendEmailTransportTests` e `FolderEmailTransportTests` (cabeçalhos).
- API: `EmailUnsubscribeApiTests` (link sem sessão, idempotência, um clique, GET não descadastra, token ruim, conta apagada, log, limite próprio, menu da conta,
  isolamento entre pessoas, e-mail de conta continua, cascata, montador que esquece o descadastro) e `AdminEmailCampaignsApiTests` (público sem quem saiu,
  contagem que muda, recusa depois de enfileirado, rodapé e cabeçalhos no e-mail real, o clique que tira do público, o teste do dono, e-mail de conta sem descadastro).
- Front: `emailPreferences.test.ts` (a tela do link nunca grava ao abrir) e `useEmailLink.test.ts` (o `#t=`).
- Provados por mutação (14): público sem o filtro, fila sem a conferência, fila sem a exigência do cabeçalho, sem repassar os cabeçalhos, `INSERT` sem a pessoa,
  origem sempre `Link`, Resend sem `headers`, `CanOptOut` sempre verdadeiro, token aceitando categoria de conta, limite igual ao do login, voltar a receber que não apaga,
  sem `ON CONFLICT`, sem `AllowAnonymous`, `MissYou` como categoria de conta.
