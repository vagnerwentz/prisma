using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Prisma.Api.Features.Admin;
using Prisma.Api.Infrastructure;
using Prisma.Api.Infrastructure.Email;
using Prisma.Api.Tests.Email;
using Prisma.Api.Tests.Infrastructure;
using Prisma.Domain.Emails;
using Shouldly;

namespace Prisma.Api.Tests.Features;

// Deixar de receber o e-mail de relacionamento (docs/admin-email.md, seção 5; AE.6): o link do e-mail (a página e o botão de um clique do
// cliente de e-mail, RFC 8058) e o menu da conta. O link não tem sessão; o menu tem.
public sealed class EmailUnsubscribeApiTests(PostgresFixture postgres) : IClassFixture<PostgresFixture>
{
    private readonly FakeClock _clock = new(new DateTime(2026, 11, 4, 15, 0, 0, DateTimeKind.Utc));
    private readonly LogSink _logs = new();

    // O banco é o mesmo para os testes da classe e cada cadastro deixa um e-mail na fila: com o lote padrão, o e-mail que o teste
    // espera pode ficar para a execução seguinte.
    private static readonly Dictionary<string, string> DefaultSettings = new()
    {
        ["RateLimiting:Auth:PermitLimit"] = "1000",
        ["Email:Outbox:BatchSize"] = "500",
    };

    private PrismaApiFactory Factory(IReadOnlyDictionary<string, string>? settings = null) =>
        new(postgres.ConnectionString, settings ?? DefaultSettings, _clock, _logs);

    private sealed record MeDto(Guid Id);

    private sealed record PreferencesDto(bool Relationship);

    private sealed record UnsubscribeDto(bool OptedOut);

    private static async Task<(HttpClient Client, string Email, Guid Id)> SignedIn(PrismaApiFactory factory)
    {
        var email = $"{Guid.NewGuid():N}@teste.com.br";
        var client = factory.CreateHttpsClient();
        (await client.PostAsJsonAsync("/auth/register", new { email, password = PrismaApiFactory.Password, acceptedTerms = true }))
            .EnsureSuccessStatusCode();
        await factory.ConfirmEmailAsync(email);
        (await client.PostAsJsonAsync("/auth/login", new { email, password = PrismaApiFactory.Password })).EnsureSuccessStatusCode();
        var id = (await client.GetFromJsonAsync<MeDto>("/auth/me"))!.Id;
        return (client, email, id);
    }

    private static string Token(PrismaApiFactory factory, Guid userId) =>
        factory.Services.GetRequiredService<UnsubscribeLinks>().CreateToken(userId, CampaignCategory.Relationship);

    // O endereço do cabeçalho do e-mail: sem o prefixo de teste (/api já vem na URL) e sem cookie nenhum, como o cliente de e-mail.
    private static Task<HttpResponseMessage> Unsubscribe(PrismaApiFactory factory, string? token, HttpContent? body = null) =>
        factory.CreateRawClient().PostAsync($"/api/email/unsubscribe{(token is null ? "" : "?t=" + Uri.EscapeDataString(token))}", body);

    private static FormUrlEncodedContent OneClickBody() => new([new("List-Unsubscribe", "One-Click")]);

    private static async Task<List<EmailOptOut>> OptOuts(PrismaApiFactory factory, Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().EmailOptOuts.AsNoTracking()
            .Where(o => o.UserId == userId).ToListAsync();
    }

    private static async Task<string> ErrorCode(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("code").GetString()!;
    }

    // ---- o link do e-mail ----

    [Fact]
    public async Task A_valid_link_opts_the_person_out_without_any_session()
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);

        var response = await Unsubscribe(factory, Token(factory, id));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<UnsubscribeDto>())!.OptedOut.ShouldBeTrue();
        var row = (await OptOuts(factory, id)).ShouldHaveSingleItem();
        row.Category.ShouldBe(CampaignCategory.Relationship);
        row.Source.ShouldBe(OptOutSource.Link);
        row.CreatedAt.ShouldBe(_clock.UtcNow);
    }

    // O cliente de e-mail pode repetir o POST, e a pessoa pode tocar duas vezes: a mesma recusa, o mesmo instante.
    [Fact]
    public async Task Asking_twice_is_the_same_as_asking_once()
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);
        var token = Token(factory, id);
        var first = _clock.UtcNow;

        (await Unsubscribe(factory, token)).StatusCode.ShouldBe(HttpStatusCode.OK);
        _clock.UtcNow = first.AddDays(3);
        (await Unsubscribe(factory, token)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await OptOuts(factory, id)).ShouldHaveSingleItem().CreatedAt.ShouldBe(first);
    }

    [Fact]
    public async Task The_one_click_post_of_the_mail_client_opts_out_and_is_marked_as_such()
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);

        var response = await Unsubscribe(factory, Token(factory, id), OneClickBody());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await OptOuts(factory, id)).ShouldHaveSingleItem().Source.ShouldBe(OptOutSource.OneClick);
    }

    [Fact]
    public async Task A_form_without_the_one_click_value_counts_as_the_page()
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);

        await Unsubscribe(factory, Token(factory, id), new FormUrlEncodedContent([new("outro", "valor")]));

        (await OptOuts(factory, id)).ShouldHaveSingleItem().Source.ShouldBe(OptOutSource.Link);
    }

    // Antivírus e pré-visualização de e-mail abrem todo link com GET: um GET que descadastrasse tiraria quem nem leu.
    [Fact]
    public async Task A_get_never_opts_anyone_out()
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);

        var response = await factory.CreateRawClient().GetAsync($"/api/email/unsubscribe?t={Uri.EscapeDataString(Token(factory, id))}");

        response.IsSuccessStatusCode.ShouldBeFalse();
        (await OptOuts(factory, id)).ShouldBeEmpty();
    }

    [Fact]
    public async Task A_link_with_somebody_elses_session_still_only_touches_the_person_in_the_token()
    {
        await using var factory = Factory();
        var (_, _, a) = await SignedIn(factory);
        var (clientB, _, b) = await SignedIn(factory);

        (await clientB.PostAsync($"/email/unsubscribe?t={Uri.EscapeDataString(Token(factory, a))}", null)).EnsureSuccessStatusCode();

        (await OptOuts(factory, a)).ShouldHaveSingleItem();
        (await OptOuts(factory, b)).ShouldBeEmpty();
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("lixo")]
    [InlineData("tampered")]
    public async Task A_link_that_is_not_ours_is_refused_and_writes_nothing(string kind)
    {
        await using var factory = Factory();
        var (_, _, id) = await SignedIn(factory);
        var real = Token(factory, id);
        var token = kind switch
        {
            "missing" => null,
            "lixo" => "isto-nao-e-um-token",
            _ => real[..^4] + (real[^4] == 'A' ? 'B' : 'A') + real[^3..],
        };

        var response = await Unsubscribe(factory, token);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorCode(response)).ShouldBe("InvalidLink");
        (await OptOuts(factory, id)).ShouldBeEmpty();
        var rejected = await _logs.WaitFor(l => l.EventId.Name == "EmailUnsubscribeRejected");
        rejected.Level.ShouldBe(LogLevel.Warning);
    }

    // Quem apagou a conta e abre um e-mail antigo não vê erro, e nada fica gravado: a resposta não conta se a conta existe.
    [Fact]
    public async Task A_link_of_a_deleted_account_answers_the_same_and_writes_nothing()
    {
        await using var factory = Factory();
        var (client, _, id) = await SignedIn(factory);
        var token = Token(factory, id);
        (await client.PostAsJsonAsync("/auth/delete-account", new { password = PrismaApiFactory.Password })).EnsureSuccessStatusCode();

        var response = await Unsubscribe(factory, token);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await OptOuts(factory, id)).ShouldBeEmpty();
    }

    [Fact]
    public async Task The_opt_out_is_logged_once_with_ids_and_never_the_address_or_the_link()
    {
        await using var factory = Factory();
        var (_, email, id) = await SignedIn(factory);
        var token = Token(factory, id);

        await Unsubscribe(factory, token, OneClickBody());
        await Unsubscribe(factory, token, OneClickBody());

        var entry = await _logs.WaitFor(l => l.EventId.Name == "EmailOptedOut" && Equals(l["UserId"], id));
        entry.Level.ShouldBe(LogLevel.Information);
        entry["Category"].ShouldBe(CampaignCategory.Relationship);
        entry["Source"].ShouldBe(OptOutSource.OneClick);
        _logs.Entries.Count(l => l.EventId.Name == "EmailOptedOut" && Equals(l["UserId"], id)).ShouldBe(1);
        _logs.Entries.Where(l => l.EventId.Name is "EmailOptedOut" or "EmailUnsubscribeRejected")
            .ShouldAllBe(l => !l.Message.Contains(email) && !l.Message.Contains(token));
    }

    // Os clientes de e-mail chegam de poucos servidores que atendem milhares de pessoas: o limite do descadastro não é o das telas de
    // entrada (aqui 1 por minuto), e tem teto próprio.
    [Fact]
    public async Task The_link_has_its_own_generous_limit_not_the_one_of_the_login_screens()
    {
        await using var factory = Factory(new Dictionary<string, string>
        {
            ["RateLimiting:Auth:PermitLimit"] = "1",
            ["RateLimiting:EmailUnsubscribe:PermitLimit"] = "3",
        });
        var token = Token(factory, Guid.NewGuid());

        for (var i = 0; i < 3; i++)
            (await Unsubscribe(factory, token)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Unsubscribe(factory, token)).StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    // ---- o menu da conta ----

    [Fact]
    public async Task A_new_account_receives_by_default()
    {
        await using var factory = Factory();
        var (client, _, _) = await SignedIn(factory);

        (await client.GetFromJsonAsync<PreferencesDto>("/email/preferences"))!.Relationship.ShouldBeTrue();
    }

    [Fact]
    public async Task The_account_menu_turns_it_off_and_on_again_and_only_the_person_can_turn_it_on()
    {
        await using var factory = Factory();
        var (client, _, id) = await SignedIn(factory);

        var off = await client.PutAsJsonAsync("/email/preferences", new { relationship = false });
        off.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await off.Content.ReadFromJsonAsync<PreferencesDto>())!.Relationship.ShouldBeFalse();
        (await client.GetFromJsonAsync<PreferencesDto>("/email/preferences"))!.Relationship.ShouldBeFalse();
        (await OptOuts(factory, id)).ShouldHaveSingleItem().Source.ShouldBe(OptOutSource.Account);

        // Desligar de novo é a mesma coisa.
        (await client.PutAsJsonAsync("/email/preferences", new { relationship = false })).EnsureSuccessStatusCode();
        (await OptOuts(factory, id)).ShouldHaveSingleItem();

        var on = await client.PutAsJsonAsync("/email/preferences", new { relationship = true });
        (await on.Content.ReadFromJsonAsync<PreferencesDto>())!.Relationship.ShouldBeTrue();
        (await OptOuts(factory, id)).ShouldBeEmpty();
        var back = await _logs.WaitFor(l => l.EventId.Name == "EmailOptedIn" && Equals(l["UserId"], id));
        back.Level.ShouldBe(LogLevel.Information);
    }

    // Quem saiu pelo link vê isso no menu; voltar a receber é uma ação dele (não existe rota anônima para isso).
    [Fact]
    public async Task Leaving_by_the_link_shows_in_the_account_menu()
    {
        await using var factory = Factory();
        var (client, _, id) = await SignedIn(factory);

        await Unsubscribe(factory, Token(factory, id));

        (await client.GetFromJsonAsync<PreferencesDto>("/email/preferences"))!.Relationship.ShouldBeFalse();
    }

    [Fact]
    public async Task The_preferences_need_a_session()
    {
        await using var factory = Factory();
        var anonymous = factory.CreateRawClient();

        (await anonymous.GetAsync("/api/email/preferences")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.PutAsJsonAsync("/api/email/preferences", new { relationship = false })).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task One_person_changing_the_preferences_never_changes_another()
    {
        await using var factory = Factory();
        var (a, _, idA) = await SignedIn(factory);
        var (b, _, idB) = await SignedIn(factory);

        (await a.PutAsJsonAsync("/email/preferences", new { relationship = false })).EnsureSuccessStatusCode();

        (await b.GetFromJsonAsync<PreferencesDto>("/email/preferences"))!.Relationship.ShouldBeTrue();
        (await OptOuts(factory, idB)).ShouldBeEmpty();
        (await OptOuts(factory, idA)).ShouldHaveSingleItem();
    }

    // ---- o que a recusa não pode atingir ----

    // A recusa é só do e-mail de relacionamento: senha nova, confirmação e avisos de segurança continuam chegando.
    [Fact]
    public async Task Someone_who_opted_out_still_gets_the_account_emails_without_any_unsubscribe_link()
    {
        await using var factory = Factory();
        var (_, email, id) = await SignedIn(factory);
        await Unsubscribe(factory, Token(factory, id));

        (await factory.CreateHttpsClient().PostAsJsonAsync("/auth/forgot-password", new { email })).EnsureSuccessStatusCode();
        await factory.Services.GetRequiredService<EmailOutboxProcessor>().RunOnceAsync(CancellationToken.None);

        var mail = factory.Services.GetRequiredService<FakeEmailTransport>().To(email).Single();
        mail.Subject.ShouldContain("senha");
        mail.Headers.ShouldBeNull();
        mail.Html.ShouldNotContain("Deixar de receber");
    }

    // Um montador novo de e-mail de relacionamento que esquecesse o descadastro: a fila falha alto em vez de mandar o e-mail sem ele.
    [Fact]
    public async Task A_relationship_email_composed_without_the_unsubscribe_is_never_sent()
    {
        await using var factory = new PrismaApiFactory(postgres.ConnectionString, DefaultSettings, _clock, _logs, services =>
        {
            foreach (var registered in services.Where(d => d.ServiceType == typeof(IEmailComposer) && d.ImplementationType == typeof(MissYouComposer)).ToList())
                services.Remove(registered);
            services.AddScoped<IEmailComposer, ForgetfulMissYouComposer>();
        });
        var (_, email, id) = await SignedIn(factory);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.OutboxEmails.Add(OutboxEmail.Create(EmailKind.MissYou, id, email, _clock.UtcNow));
            await db.SaveChangesAsync();
        }

        await factory.Services.GetRequiredService<EmailOutboxProcessor>().RunOnceAsync(CancellationToken.None);

        factory.Services.GetRequiredService<FakeEmailTransport>().To(email).ShouldBeEmpty();
        using var check = factory.Services.CreateScope();
        var queued = await check.ServiceProvider.GetRequiredService<AppDbContext>().OutboxEmails.AsNoTracking()
            .SingleAsync(e => e.UserId == id && e.Kind == EmailKind.MissYou);
        queued.Status.ShouldBe(EmailStatus.Failed);
        queued.LastError.ShouldBe("missing_unsubscribe");
    }

    private sealed class ForgetfulMissYouComposer : IEmailComposer
    {
        public EmailKind Kind => EmailKind.MissYou;

        public Task<EmailContent?> ComposeAsync(OutboxEmail email, CancellationToken ct) =>
            Task.FromResult<EmailContent?>(new EmailContent("Sentimos sua falta", "<p>Volte</p>", "Volte"));
    }

    [Fact]
    public async Task Deleting_the_account_takes_the_opt_out_with_it()
    {
        await using var factory = Factory();
        var (client, _, id) = await SignedIn(factory);
        await Unsubscribe(factory, Token(factory, id));
        (await OptOuts(factory, id)).ShouldHaveSingleItem();

        (await client.PostAsJsonAsync("/auth/delete-account", new { password = PrismaApiFactory.Password })).EnsureSuccessStatusCode();

        (await OptOuts(factory, id)).ShouldBeEmpty();
    }
}
