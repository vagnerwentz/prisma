namespace Prisma.Api.Features.EmailPreferences;

// O que a pessoa recebe por e-mail (docs/admin-email.md, seção 5): o descadastro pelo link e o menu da conta.
public static class EmailPreferencesModule
{
    public static IServiceCollection AddEmailPreferencesFeatures(this IServiceCollection services)
    {
        services.AddScoped<UnsubscribeEmail.Handler>();
        services.AddScoped<GetEmailPreferences.Handler>();
        services.AddScoped<UpdateEmailPreferences.Handler>();
        return services;
    }

    public static void MapEmailPreferencesEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/email");
        UnsubscribeEmail.Map(group);
        GetEmailPreferences.Map(group);
        UpdateEmailPreferences.Map(group);
    }
}
