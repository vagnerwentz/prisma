using Prisma.Api.Infrastructure.Auth;
using Prisma.Api.Infrastructure.Email;
using Prisma.Api.Infrastructure.Http;
using Prisma.Api.Infrastructure.Logging;
using Prisma.Domain;

namespace Prisma.Api.Features.EmailPreferences;

// Deixar de receber o e-mail de relacionamento pelo link do e-mail (docs/admin-email.md, seção 5). Atende os dois caminhos com o
// mesmo token: a página /descadastrar (a pessoa toca no botão) e o botão do cliente de e-mail (RFC 8058: o Gmail e o Yahoo fazem
// um POST com `List-Unsubscribe=One-Click` no endereço do cabeçalho, sem página e sem cookie).
//
// POST e nunca GET: antivírus e pré-visualização de e-mail abrem todo link, e um GET descadastraria quem nem leu. O GET não existe
// nesta rota. Sem login (o pedido do cliente de e-mail não tem sessão): quem manda é o token, que só diz "esta pessoa, esta
// categoria". Sem redirecionar (o cliente de e-mail não segue) e sem contar se a conta ainda existe: token válido responde igual.
public static class UnsubscribeEmail
{
    public sealed record Response(bool OptedOut);

    public static readonly Error InvalidLink = new(
        ErrorType.Validation, "Este link não vale mais. Se ainda quiser deixar de receber, use o menu da conta no app.", "InvalidLink");

    public sealed class Handler(UnsubscribeLinks links, EmailOptOuts optOuts, ILogger<Handler> logger)
    {
        public async Task<Result<bool>> Execute(string? token, OptOutSource source, CancellationToken ct)
        {
            if (links.ReadToken(token) is not var (userId, category))
            {
                logger.EmailUnsubscribeRejected(string.IsNullOrWhiteSpace(token) ? "MissingToken" : "InvalidToken");
                return InvalidLink;
            }

            // Já tinha recusado, ou a conta já não existe: a resposta é a mesma, e só a recusa nova vai ao log.
            if (await optOuts.OptOutAsync(userId, category, source, ct))
                logger.EmailOptedOut(userId, category, source);
            return true;
        }
    }

    // O botão do próprio cliente de e-mail manda o corpo `List-Unsubscribe=One-Click` (RFC 8058, seção 3.1); a página manda sem corpo.
    private static async Task<OptOutSource> SourceOf(HttpRequest request, CancellationToken ct)
    {
        if (!request.HasFormContentType)
            return OptOutSource.Link;
        try
        {
            var form = await request.ReadFormAsync(ct);
            return form["List-Unsubscribe"] == "One-Click" ? OptOutSource.OneClick : OptOutSource.Link;
        }
        catch (InvalidDataException)
        {
            return OptOutSource.Link;
        }
    }

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapPost("/unsubscribe", async (string? t, HttpRequest request, Handler handler, CancellationToken ct) =>
            {
                var result = await handler.Execute(t, await SourceOf(request, ct), ct);
                return result.IsSuccess ? Results.Ok(new Response(OptedOut: true)) : result.Error.ToProblem();
            })
            .AllowAnonymous()
            .RequireRateLimiting(AuthSetup.EmailUnsubscribeRateLimitPolicy)
            .Produces<Response>(200)
            .ProducesProblem(400)
            .ProducesProblem(429);
}
