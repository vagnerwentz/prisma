using Prisma.Domain.Emails;

namespace Prisma.Api.Infrastructure.Email;

// De onde veio o pedido de deixar de receber: o botão da página do link, o botão do próprio cliente de e-mail (RFC 8058) ou o
// menu da conta. Fica gravado só para o dono saber como a pessoa saiu; não muda o efeito.
public enum OptOutSource
{
    Link,
    OneClick,
    Account,
}

// "Esta pessoa não quer receber este tipo de e-mail" (docs/admin-email.md, seção 5). Só as recusas são gravadas: sem linha, a pessoa
// recebe (o legítimo interesse é o padrão, e a recusa o direito de oposição). Tabela sem dono (AppDbContext.GlobalTables): o
// pedido do cliente de e-mail chega sem sessão, então a linha leva o UserId como referência e a conta apagada a leva junto
// (cascata). Voltar a receber apaga a linha; nada é reativado sozinho.
public sealed class EmailOptOut
{
    private EmailOptOut()
    {
    }

    public Guid UserId { get; private set; }

    public CampaignCategory Category { get; private set; }

    public OptOutSource Source { get; private set; }

    public DateTime CreatedAt { get; private set; }
}
