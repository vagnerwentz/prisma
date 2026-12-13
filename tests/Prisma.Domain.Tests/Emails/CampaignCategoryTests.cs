using Prisma.Domain.Emails;
using Shouldly;

namespace Prisma.Domain.Tests.Emails;

// docs/admin-email.md, 5 (AE.6): quem pode deixar de receber. A confirmação e a senha são parte do serviço (a pessoa não pode
// recusá-los); o "sentimos sua falta" é opcional, e a recusa é um direito (LGPD, art. 18, § 2º).
public sealed class CampaignCategoryTests
{
    [Fact]
    public void A_relationship_email_can_be_refused() =>
        CampaignCategory.Relationship.CanOptOut().ShouldBeTrue();

    [Fact]
    public void An_account_email_can_never_be_refused() =>
        CampaignCategory.Account.CanOptOut().ShouldBeFalse();

    [Fact]
    public void Requiring_an_opt_out_of_an_account_category_fails_loudly() =>
        Should.Throw<ArgumentException>(() => CampaignCategory.Account.RequireOptOut());

    [Fact]
    public void Requiring_an_opt_out_of_a_relationship_category_passes() =>
        Should.NotThrow(() => CampaignCategory.Relationship.RequireOptOut());

    // Categoria nova obriga a decidir: se esta lista não bater com o enum, o teste acusa antes de a regra ficar sem dono.
    [Fact]
    public void Every_category_has_a_decision()
    {
        var decided = new[] { CampaignCategory.Account, CampaignCategory.Relationship };
        Enum.GetValues<CampaignCategory>().Order().ShouldBe(decided.Order());
    }
}
