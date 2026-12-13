using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Prisma.Api.Infrastructure;

namespace Prisma.Api.Tests.Infrastructure;

// Roda uma ação logo depois da primeira consulta que contém o trecho, com o pedido que a fez parado no meio. Serve para pôr um segundo
// pedido exatamente ali, e provar uma corrida sem depender de sorte. Armada, dispara uma vez só (os pedidos de dentro dela passam direto).
public sealed class RunAfterQuery(string fragment) : DbCommandInterceptor
{
    private Func<Task>? _action;

    public bool Ran { get; private set; }

    public void Arm(Func<Task> action) => _action = action;

    public void Register(IServiceCollection services) =>
        services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(this));

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        if (command.CommandText.Contains(fragment) && Interlocked.Exchange(ref _action, null) is { } action)
        {
            await action();
            Ran = true;
        }

        return result;
    }
}
