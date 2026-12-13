using Prisma.Api.Infrastructure.Email;
using Prisma.Domain.Emails;
using Shouldly;

namespace Prisma.Api.Tests.Email;

// Quem pode deixar de receber o quê (docs/admin-email.md, seção 5). O tipo de e-mail decide a categoria, e a fila recusa
// enviar um e-mail de relacionamento sem o jeito de recusá-lo.
public sealed class EmailKindsTests
{
    // Tipo novo no enum sem categoria acusa aqui, antes de o primeiro envio dele.
    [Fact]
    public void Every_kind_has_a_category()
    {
        foreach (var kind in Enum.GetValues<EmailKind>())
            Should.NotThrow(() => kind.CategoryOf(), $"{kind} está sem categoria");
    }

    [Theory]
    [InlineData(EmailKind.ConfirmEmail)]
    [InlineData(EmailKind.AlreadyRegistered)]
    [InlineData(EmailKind.ResetPassword)]
    [InlineData(EmailKind.PasswordChanged)]
    [InlineData(EmailKind.ConfirmEmailReminder)]
    public void The_account_emails_can_never_be_refused(EmailKind kind) =>
        kind.CategoryOf().CanOptOut().ShouldBeFalse();

    [Fact]
    public void The_miss_you_email_can_be_refused() =>
        EmailKind.MissYou.CategoryOf().ShouldBe(CampaignCategory.Relationship);

    private static EmailContent Content(IReadOnlyDictionary<string, string>? headers) => new("Assunto", "<p>Oi</p>", "Oi", headers);

    [Fact]
    public void A_relationship_email_without_the_unsubscribe_header_is_refused() =>
        EmailKinds.LacksUnsubscribe(EmailKind.MissYou, Content(null)).ShouldBeTrue();

    [Fact]
    public void A_relationship_email_with_only_the_post_header_is_refused()
    {
        var onlyPost = new Dictionary<string, string> { ["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click" };

        EmailKinds.LacksUnsubscribe(EmailKind.MissYou, Content(onlyPost)).ShouldBeTrue();
    }

    [Fact]
    public void A_relationship_email_with_the_unsubscribe_header_goes()
    {
        var headers = new Dictionary<string, string> { ["List-Unsubscribe"] = "<https://prismamoney.com.br/api/email/unsubscribe?t=abc>" };

        EmailKinds.LacksUnsubscribe(EmailKind.MissYou, Content(headers)).ShouldBeFalse();
    }

    [Theory]
    [InlineData(EmailKind.ConfirmEmail)]
    [InlineData(EmailKind.ResetPassword)]
    [InlineData(EmailKind.ConfirmEmailReminder)]
    public void An_account_email_does_not_need_the_unsubscribe(EmailKind kind) =>
        EmailKinds.LacksUnsubscribe(kind, Content(null)).ShouldBeFalse();
}
