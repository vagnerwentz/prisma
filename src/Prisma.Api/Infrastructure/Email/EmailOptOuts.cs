using Microsoft.EntityFrameworkCore;
using Prisma.Domain;
using Prisma.Domain.Emails;

namespace Prisma.Api.Infrastructure.Email;

// Quem deixou de receber o e-mail de relacionamento (docs/admin-email.md, seção 5). A leitura e as duas escritas moram aqui para o
// link, o cliente de e-mail, o menu da conta, o público do disparo e a fila falarem da mesma tabela do mesmo jeito.
//
// Recusar é idempotente e não depende de a pessoa ainda existir: um INSERT … ON CONFLICT DO NOTHING que só grava se a conta existe,
// numa instrução só (dois toques, ou o cliente de e-mail repetindo o POST, nunca dão erro nem duas linhas). Voltar a receber só
// existe como ação da própria pessoa logada; nada neste serviço reativa sozinho.
public sealed class EmailOptOuts(AppDbContext db, IClock clock)
{
    public Task<bool> IsOptedOutAsync(Guid userId, CampaignCategory category, CancellationToken ct) =>
        db.EmailOptOuts.AsNoTracking().AnyAsync(o => o.UserId == userId && o.Category == category, ct);

    // Verdadeiro só quando a recusa é nova: quem já tinha recusado, ou a conta que já não existe, devolve falso (e quem chama
    // responde igual nos dois casos).
    public async Task<bool> OptOutAsync(Guid userId, CampaignCategory category, OptOutSource source, CancellationToken ct)
    {
        category.RequireOptOut();
        var (categoryName, sourceName, now) = (category.ToString(), source.ToString(), clock.UtcNow);
        var inserted = await db.Database.ExecuteSqlAsync($"""
            INSERT INTO email_opt_outs (user_id, category, source, created_at)
            SELECT u.id, {categoryName}, {sourceName}, {now} FROM users u WHERE u.id = {userId}
            ON CONFLICT (user_id, category) DO NOTHING
            """, ct);
        return inserted > 0;
    }

    // Verdadeiro se havia uma recusa a desfazer.
    public async Task<bool> OptInAsync(Guid userId, CampaignCategory category, CancellationToken ct)
    {
        category.RequireOptOut();
        return await db.EmailOptOuts.Where(o => o.UserId == userId && o.Category == category).ExecuteDeleteAsync(ct) > 0;
    }
}
