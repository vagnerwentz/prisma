using Prisma.Api.Infrastructure.Email;
using Prisma.Domain;
using Prisma.Domain.Emails;

namespace Prisma.Api.Features.Admin;

public enum CampaignAudienceKind
{
    // Cadastrou e não confirmou o e-mail há N dias ou mais.
    StuckSignup,

    // Confirmou o e-mail e está sem acesso há N dias ou mais.
    Inactive,
}

// Um modelo de disparo: o e-mail, a quem vai e com que cuidado (docs/admin-email.md, seção 4). Modelo novo entra aqui, com o
// montador do e-mail (IEmailComposer) e o texto (CampaignEmails).
public sealed record CampaignTemplate(
    string Code,
    EmailKind Kind,
    CampaignAudienceKind Audience,
    string Name,
    string Description,
    string AudienceLabel,
    // O "há N dias" que a tela propõe; o dono troca.
    int DefaultDays,
    // Quanto esperar para mandar o mesmo modelo à mesma pessoa de novo; nulo = uma vez por conta, para sempre.
    int? MinDaysBetween)
{
    // Vem do tipo de e-mail (EmailKinds.CategoryOf), para o catálogo, a fila e o descadastro nunca discordarem.
    public CampaignCategory Category => Kind.CategoryOf();
}

public static class EmailCampaignCatalog
{
    // O descadastro existe (AE.6/AE.7): o e-mail de relacionamento leva o link e o cabeçalho de um clique, o público deixa de fora quem
    // recusou, e a fila confere os dois na hora de enviar (EmailKinds.LacksUnsubscribe). A trava continua no CampaignGuard, que
    // recusa um modelo de relacionamento sempre que isto for falso.
    public static bool UnsubscribeAvailable => true;

    public static readonly Error UnknownTemplate = new(ErrorType.NotFound, "Modelo de e-mail desconhecido.", "UnknownTemplate");

    public static readonly IReadOnlyList<CampaignTemplate> All =
    [
        new("confirm-reminder", EmailKind.ConfirmEmailReminder, CampaignAudienceKind.StuckSignup,
            "Falta confirmar o e-mail",
            "Lembra quem criou a conta e não confirmou o e-mail, com um link novo. Um lembrete por conta, para sempre.",
            "Contas sem o e-mail confirmado há N dias ou mais",
            DefaultDays: 3, MinDaysBetween: null),
        new("miss-you", EmailKind.MissYou, CampaignAudienceKind.Inactive,
            "Sentimos sua falta",
            "Convida a voltar quem confirmou o e-mail e está sem acessar o app. Leva o link para deixar de receber, e quem já pediu fica de fora.",
            "Contas sem acesso há N dias ou mais",
            DefaultDays: 30, MinDaysBetween: 30),
    ];

    public static CampaignTemplate? Find(string? code) =>
        All.FirstOrDefault(t => string.Equals(t.Code, code, StringComparison.Ordinal));

    // Por que o modelo não pode sair para o público, ou nulo se pode. Vale também para a tela.
    public static string? BlockedCode(CampaignTemplate template) =>
        template.Category == CampaignCategory.Relationship && !UnsubscribeAvailable ? "UnsubscribeRequired" : null;
}
