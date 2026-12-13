using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Prisma.Api.Infrastructure;
using Prisma.Api.Infrastructure.Email;
using Prisma.Domain.Emails;
using Shouldly;

namespace Prisma.Api.Tests.Email;

// O token do link de descadastro (docs/admin-email.md, seção 5): sem estado, sem prazo, e só diz "esta pessoa, esta categoria".
// Sem banco: o Data Protection roda na memória.
public sealed class UnsubscribeLinksTests
{
    private static readonly Uri PublicUrl = new("https://prismamoney.com.br/");
    private static readonly Guid User = Guid.Parse("0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10");

    private static UnsubscribeLinks Create(IDataProtectionProvider? provider = null) =>
        new(provider ?? new EphemeralDataProtectionProvider(), Options.Create(new AppOptions { PublicUrl = PublicUrl }));

    [Fact]
    public void A_token_reads_back_to_the_same_person_and_category()
    {
        var links = Create();

        var read = links.ReadToken(links.CreateToken(User, CampaignCategory.Relationship));

        read.ShouldNotBeNull();
        read.Value.UserId.ShouldBe(User);
        read.Value.Category.ShouldBe(CampaignCategory.Relationship);
    }

    // Vai num fragmento (a página) e numa query (o clique do cliente de e-mail) sem escapar nada.
    [Fact]
    public void The_token_is_url_safe_and_does_not_show_who_it_is()
    {
        var token = Create().CreateToken(User, CampaignCategory.Relationship);

        token.ShouldMatch("^[A-Za-z0-9_-]+$");
        token.ShouldNotContain(User.ToString("D"));
        token.ShouldNotContain(Convert.ToBase64String(User.ToByteArray()));
    }

    [Fact]
    public void A_token_has_no_expiry()
    {
        // Um e-mail aberto meses depois ainda descadastra: o token não leva prazo, e o relógio não entra na leitura.
        var links = Create();
        var token = links.CreateToken(User, CampaignCategory.Relationship);

        links.ReadToken(token).ShouldNotBeNull();
        links.ReadToken(token).ShouldNotBeNull(); // e o cliente de e-mail pode repetir: não é de uso único
    }

    [Fact]
    public void A_tampered_token_is_refused()
    {
        var links = Create();
        var token = links.CreateToken(User, CampaignCategory.Relationship);
        var changed = token[..^4] + (token[^4] == 'A' ? 'B' : 'A') + token[^3..];

        links.ReadToken(changed).ShouldBeNull();
        links.ReadToken(token[..^6]).ShouldBeNull();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("exemplo")]
    [InlineData("não é um token")]
    public void Garbage_is_refused(string? text) => Create().ReadToken(text).ShouldBeNull();

    [Fact]
    public void A_very_long_text_is_refused_without_trying_to_decrypt_it() =>
        Create().ReadToken(new string('A', 5000)).ShouldBeNull();

    [Fact]
    public void A_token_of_another_purpose_does_not_open_this_one()
    {
        // O mesmo anel de chaves, mas outra finalidade (o link da senha nova, por exemplo, também passa pelo Data Protection).
        var provider = new EphemeralDataProtectionProvider();
        var other = provider.CreateProtector("Prisma.OtherPurpose").Protect($"{User:D}|{CampaignCategory.Relationship}");

        Create(provider).ReadToken(other).ShouldBeNull();
    }

    [Fact]
    public void A_token_from_another_key_ring_is_refused()
    {
        var token = Create().CreateToken(User, CampaignCategory.Relationship);

        Create(new EphemeralDataProtectionProvider()).ReadToken(token).ShouldBeNull();
    }

    // Não dá para recusar o e-mail de conta (senha, confirmação): nem criando o token, nem lendo um que alguém montou.
    [Fact]
    public void An_account_category_can_neither_be_created_nor_read()
    {
        var provider = new EphemeralDataProtectionProvider();
        var links = Create(provider);

        Should.Throw<ArgumentException>(() => links.CreateToken(User, CampaignCategory.Account));

        var forged = provider.CreateProtector(UnsubscribeLinks.Purpose).Protect($"{User:D}|{CampaignCategory.Account}");
        links.ReadToken(forged).ShouldBeNull();
    }

    [Theory]
    [InlineData("não-é-guid|Relationship")]
    [InlineData("0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10|Marketing")]
    [InlineData("0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10|99")]
    [InlineData("0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10")]
    [InlineData("0199e3a2-6f1c-7d3e-9a41-5b8c2d7e4f10|Relationship|extra")]
    public void A_signed_payload_in_the_wrong_shape_is_refused(string payload)
    {
        var provider = new EphemeralDataProtectionProvider();
        var forged = provider.CreateProtector(UnsubscribeLinks.Purpose).Protect(payload);

        Create(provider).ReadToken(forged).ShouldBeNull();
    }

    [Fact]
    public void The_page_link_keeps_the_token_in_the_fragment_and_the_one_click_link_in_the_query()
    {
        var links = Create();

        var pair = links.For(User, CampaignCategory.Relationship);

        pair.PageLink.GetLeftPart(UriPartial.Path).ShouldBe("https://prismamoney.com.br/descadastrar");
        pair.OneClickLink.GetLeftPart(UriPartial.Path).ShouldBe("https://prismamoney.com.br/api/email/unsubscribe");
        pair.PageLink.Fragment.ShouldStartWith("#t=");
        pair.OneClickLink.Query.ShouldStartWith("?t=");
        var fromPage = pair.PageLink.Fragment["#t=".Length..];
        var fromQuery = Uri.UnescapeDataString(pair.OneClickLink.Query["?t=".Length..]);
        fromPage.ShouldBe(fromQuery);
        links.ReadToken(fromPage)!.Value.UserId.ShouldBe(User);
    }

    [Fact]
    public void The_example_link_has_the_same_shape_but_never_opens_anything()
    {
        var links = Create();

        var example = links.Example();

        example.PageLink.ToString().ShouldStartWith("https://prismamoney.com.br/descadastrar#t=");
        example.OneClickLink.ToString().ShouldStartWith("https://prismamoney.com.br/api/email/unsubscribe?t=");
        links.ReadToken(example.PageLink.Fragment["#t=".Length..]).ShouldBeNull();
    }
}
