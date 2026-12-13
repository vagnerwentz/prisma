using Prisma.Api.Infrastructure.Auth;
using Prisma.Api.Infrastructure.Email;
using Prisma.Domain.Emails;

namespace Prisma.Api.Features.EmailPreferences;

// O que a pessoa recebe, para o menu da conta (docs/admin-email.md, seção 5). Hoje há uma só escolha: o e-mail de relacionamento
// ("sentimos sua falta"). Os de conta (senha, confirmação) não aparecem: não dá para recusá-los.
public static class GetEmailPreferences
{
    // `Relationship` verdadeiro = a pessoa recebe.
    public sealed record Response(bool Relationship);

    public sealed class Handler(EmailOptOuts optOuts, ICurrentUser currentUser)
    {
        public async Task<Response> Execute(CancellationToken ct) =>
            new(Relationship: !await optOuts.IsOptedOutAsync(currentUser.UserId, CampaignCategory.Relationship, ct));
    }

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapGet("/preferences", async (Handler handler, CancellationToken ct) => Results.Ok(await handler.Execute(ct)))
            .Produces<Response>(200)
            .ProducesProblem(401);
}
