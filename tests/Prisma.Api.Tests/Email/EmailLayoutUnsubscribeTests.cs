using Prisma.Api.Infrastructure.Email;
using Shouldly;

namespace Prisma.Api.Tests.Email;

// O rodapé e os cabeçalhos do descadastro no layout (docs/admin-email.md, seção 5, e RFC 8058): só nos e-mails que a pessoa pode
// deixar de receber.
public sealed class EmailLayoutUnsubscribeTests
{
    private static readonly Uri PublicUrl = new("https://prismamoney.com.br/");

    private static readonly EmailUnsubscribe Unsubscribe = new(
        new Uri("https://prismamoney.com.br/descadastrar#t=abc_DEF-123"),
        new Uri("https://prismamoney.com.br/api/email/unsubscribe?t=abc_DEF-123"));

    private static EmailTemplate Template(EmailUnsubscribe? unsubscribe) => new(
        Subject: "Sentimos sua falta no Prisma Money",
        Preheader: "Suas contas continuam guardadas.",
        Eyebrow: "Faz um tempo",
        Title: "Sentimos sua falta",
        Paragraphs: ["Faz um tempo que você não aparece."],
        Unsubscribe: unsubscribe);

    [Fact]
    public void An_email_with_the_unsubscribe_says_why_the_person_receives_it_and_links_the_page()
    {
        var content = EmailLayout.Render(Template(Unsubscribe), PublicUrl);

        content.Html.ShouldContain("Você recebe este e-mail porque tem uma conta no Prisma Money.");
        content.Html.ShouldContain("""href="https://prismamoney.com.br/descadastrar#t=abc_DEF-123" """.TrimEnd());
        content.Html.ShouldContain("Deixar de receber este tipo de e-mail");
        content.Text.ShouldContain("Você recebe este e-mail porque tem uma conta no Prisma Money.");
        content.Text.ShouldContain("Para deixar de receber este tipo de e-mail: https://prismamoney.com.br/descadastrar#t=abc_DEF-123");
    }

    // Não pode dizer "porque você aceitou receber": o motivo verdadeiro é a conta (legítimo interesse), não um aceite.
    [Fact]
    public void The_footer_never_claims_a_consent_that_was_not_given()
    {
        var content = EmailLayout.Render(Template(Unsubscribe), PublicUrl);

        content.Html.ShouldNotContain("aceitou");
        content.Text.ShouldNotContain("aceitou");
    }

    [Fact]
    public void The_one_click_headers_come_together_and_point_to_the_post_endpoint()
    {
        var content = EmailLayout.Render(Template(Unsubscribe), PublicUrl);

        content.Headers.ShouldNotBeNull();
        content.Headers!["List-Unsubscribe"].ShouldBe("<https://prismamoney.com.br/api/email/unsubscribe?t=abc_DEF-123>");
        content.Headers["List-Unsubscribe-Post"].ShouldBe("List-Unsubscribe=One-Click");
        content.Headers.Count.ShouldBe(2);
    }

    // O Gmail mostraria "cancelar inscrição" numa confirmação de e-mail ou numa senha nova: e-mail de conta nunca leva.
    [Fact]
    public void An_email_without_the_unsubscribe_has_neither_the_footer_nor_the_headers()
    {
        var content = EmailLayout.Render(Template(null), PublicUrl);

        content.Headers.ShouldBeNull();
        content.Html.ShouldNotContain("Deixar de receber");
        content.Html.ShouldNotContain("descadastrar");
        content.Text.ShouldNotContain("deixar de receber");
        content.Text.ShouldNotContain("descadastrar");
    }
}
