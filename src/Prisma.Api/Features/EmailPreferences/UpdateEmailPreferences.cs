using Prisma.Api.Infrastructure.Auth;
using Prisma.Api.Infrastructure.Email;
using Prisma.Api.Infrastructure.Logging;
using Prisma.Domain.Emails;

namespace Prisma.Api.Features.EmailPreferences;

// Deixar de receber, ou voltar a receber, pelo menu da conta (docs/admin-email.md, seção 5). Voltar a receber só existe aqui, com a
// pessoa logada: o link do e-mail só sabe sair, e nada reativa sozinho (nem entrar de novo no app).
public static class UpdateEmailPreferences
{
    public sealed record Request(bool Relationship);

    public sealed class Handler(EmailOptOuts optOuts, ICurrentUser currentUser, ILogger<Handler> logger)
    {
        public async Task<GetEmailPreferences.Response> Execute(Request request, CancellationToken ct)
        {
            var userId = currentUser.UserId;
            const CampaignCategory category = CampaignCategory.Relationship;

            if (request.Relationship)
            {
                if (await optOuts.OptInAsync(userId, category, ct))
                    logger.EmailOptedIn(userId, category);
            }
            else if (await optOuts.OptOutAsync(userId, category, OptOutSource.Account, ct))
            {
                logger.EmailOptedOut(userId, category, OptOutSource.Account);
            }

            return new GetEmailPreferences.Response(request.Relationship);
        }
    }

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapPut("/preferences", async (Request request, Handler handler, CancellationToken ct) =>
                Results.Ok(await handler.Execute(request, ct)))
            .Produces<GetEmailPreferences.Response>(200)
            .ProducesProblem(400)
            .ProducesProblem(401);
}
