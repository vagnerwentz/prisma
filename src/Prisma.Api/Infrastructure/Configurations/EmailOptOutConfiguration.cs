using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Prisma.Api.Infrastructure.Auth;
using Prisma.Api.Infrastructure.Email;

namespace Prisma.Api.Infrastructure.Configurations;

// Quem deixou de receber um tipo de e-mail (docs/admin-email.md, seção 5). Sem dono (AppDbContext.GlobalTables).
public sealed class EmailOptOutConfiguration : IEntityTypeConfiguration<EmailOptOut>
{
    public void Configure(EntityTypeBuilder<EmailOptOut> builder)
    {
        builder.ToTable("email_opt_outs");
        // Uma linha por pessoa e categoria: recusar duas vezes é a mesma recusa (INSERT … ON CONFLICT DO NOTHING).
        builder.HasKey(o => new { o.UserId, o.Category });
        builder.Property(o => o.Category).HasConversion<string>().HasMaxLength(30);
        builder.Property(o => o.Source).HasConversion<string>().HasMaxLength(30);

        // A conta apagada leva junto a recusa (AccountDeletionTests confere a cascata).
        builder.HasOne<AppUser>().WithMany().HasForeignKey(o => o.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
