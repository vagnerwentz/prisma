using Prisma.Domain.Emails;

namespace Prisma.Api.Infrastructure.Email;

// Os e-mails que o Prisma manda (docs/email.md, seção 4). Gravado como texto na fila.
public enum EmailKind
{
    ConfirmEmail,
    AlreadyRegistered,
    ResetPassword,
    PasswordChanged,

    // Disparos do admin (docs/admin-email.md, seção 4): saem de um modelo e um público escolhidos pelo dono, não de um pedido da pessoa.
    ConfirmEmailReminder,
    MissYou,
}

public static class EmailKinds
{
    // A categoria de cada tipo, o único lugar onde isso se decide: o catálogo dos disparos, o público, a fila e o descadastro leem daqui.
    // Tipo novo no enum cai no `throw` até ganhar a sua categoria; o teste EmailKindsTests percorre o enum inteiro e acusa antes do envio.
    public static CampaignCategory CategoryOf(this EmailKind kind) => kind switch
    {
        EmailKind.ConfirmEmail or EmailKind.AlreadyRegistered or EmailKind.ResetPassword or EmailKind.PasswordChanged
            or EmailKind.ConfirmEmailReminder => CampaignCategory.Account,
        EmailKind.MissYou => CampaignCategory.Relationship,
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Tipo de e-mail sem categoria."),
    };

    // Um e-mail que a pessoa pode recusar nunca sai sem o jeito de recusar: o link no rodapé (que o montador põe) e o cabeçalho do
    // cliente de e-mail. A fila confere isto antes de enviar, para um montador novo que esqueça de pôr o descadastro falhar alto em
    // vez de mandar o e-mail sem ele.
    public static bool LacksUnsubscribe(EmailKind kind, EmailContent content) =>
        kind.CategoryOf().CanOptOut() && content.Headers?.ContainsKey(EmailLayout.ListUnsubscribeHeader) != true;
}
