using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Prisma.Domain.Emails;

namespace Prisma.Api.Infrastructure.Email;

// O link para deixar de receber (docs/admin-email.md, seção 5): dois endereços do mesmo token, um para a pessoa (a página, com a
// confirmação) e um para o botão do próprio cliente de e-mail (RFC 8058, um POST sem página).
public sealed record EmailUnsubscribe(Uri PageLink, Uri OneClickLink);

// Faz e lê o token do link de descadastro.
//
// Sem estado, sem tabela: o token é o par (pessoa, categoria) cifrado e assinado pelo Data Protection, com as mesmas chaves do cookie
// (no Postgres, dentro do backup). Não tem prazo, de propósito: a pessoa abre um e-mail antigo meses depois e tem de conseguir sair.
// Também não tem "uso único": o cliente de e-mail pode repetir o POST, e recusar duas vezes é a mesma recusa. Por isso não leva o
// SecurityStamp (trocar a senha não pode matar o link) nem o e-mail (que pode mudar). Quem tem o link só consegue uma coisa: deixar
// aquela pessoa de fora daquela categoria. Não lê nada, e voltar a receber exige a conta logada.
//
// O propósito leva a versão: subir para v2 invalida de uma vez todos os links já enviados (se um dia for preciso). Um token de
// outra finalidade (senha nova, cookie) não abre este, porque cada propósito tem a própria chave derivada.
public sealed class UnsubscribeLinks(IDataProtectionProvider provider, IOptions<AppOptions> app)
{
    public const string Purpose = "Prisma.EmailUnsubscribe.v1";

    private const char Separator = '|';

    // Só para a prévia: o link tem a forma de um de verdade e nenhuma validade.
    private const string ExampleToken = "exemplo";

    private readonly IDataProtector _protector = provider.CreateProtector(Purpose);

    // O token vem em base64url: serve ao fragmento da página e à query do POST sem escapar nada.
    public string CreateToken(Guid userId, CampaignCategory category)
    {
        category.RequireOptOut();
        return _protector.Protect($"{userId:D}{Separator}{category}");
    }

    // Nulo: não é um token nosso (cortado, mexido, de outro propósito ou de uma chave que não existe mais) ou fala de uma categoria que a
    // pessoa não pode recusar. Quem chama não distingue os casos, para não contar nada a quem só tem o texto.
    public (Guid UserId, CampaignCategory Category)? ReadToken(string? token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 1000)
            return null;

        string payload;
        try
        {
            payload = _protector.Unprotect(token);
        }
        catch (CryptographicException)
        {
            return null;
        }

        var parts = payload.Split(Separator);
        if (parts.Length != 2 || !Guid.TryParseExact(parts[0], "D", out var userId)
            || !Enum.TryParse(parts[1], out CampaignCategory category) || !Enum.IsDefined(category) || !category.CanOptOut())
            return null;
        return (userId, category);
    }

    public EmailUnsubscribe For(Guid userId, CampaignCategory category) => Links(CreateToken(userId, category));

    // Para a prévia do admin: nunca um token que valha.
    public EmailUnsubscribe Example() => Links(ExampleToken);

    private EmailUnsubscribe Links(string token)
    {
        var publicUrl = app.Value.PublicUrl;
        return new EmailUnsubscribe(
            PageLink: new Uri(publicUrl, $"descadastrar#t={token}"),
            OneClickLink: new Uri(publicUrl, $"api/email/unsubscribe?t={Uri.EscapeDataString(token)}"));
    }
}
