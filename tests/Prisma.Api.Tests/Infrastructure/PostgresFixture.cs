using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Prisma.Api.Infrastructure;
using Testcontainers.PostgreSql;

namespace Prisma.Api.Tests.Infrastructure;

// Um Postgres para a suíte inteira e um banco para cada classe de teste (IClassFixture<PostgresFixture>).
//
// É o que deixa as classes rodarem em paralelo: o xUnit paraleliza as classes entre si, e nenhuma enxerga o que a outra grava (nem nas
// tabelas sem dono, como as taxas e o catálogo de ativos). Os testes de uma mesma classe continuam em fila e dividem o banco dela.
// O schema vem das migrations reais, aplicadas uma vez num banco modelo, que cada classe copia (CREATE DATABASE ... TEMPLATE).
// O container não é parado aqui: o Testcontainers o remove quando o processo dos testes acaba.
public sealed class PostgresFixture : IAsyncLifetime
{
    private const string Template = "prisma_template";

    // Cada classe em paralelo tem o seu pool de conexões; o padrão do Postgres (100) não bastaria.
    private const string MaxConnections = "max_connections=500";

    private static readonly Lazy<Task<PostgreSqlContainer>> Server = new(StartServer);

    private readonly string _database = $"test_{Guid.NewGuid():N}";

    public string ConnectionString { get; private set; } = "";

    public async Task InitializeAsync()
    {
        var server = await Server.Value;
        await Execute(server.GetConnectionString(), $"CREATE DATABASE {_database} TEMPLATE {Template}");
        ConnectionString = For(server, _database);
    }

    public async Task DisposeAsync()
    {
        await using (var connection = new NpgsqlConnection(ConnectionString))
            NpgsqlConnection.ClearPool(connection);
        var server = await Server.Value;
        await Execute(server.GetConnectionString(), $"DROP DATABASE {_database} WITH (FORCE)");
    }

    private static async Task<PostgreSqlContainer> StartServer()
    {
        var server = new PostgreSqlBuilder("postgres:18").WithCommand("-c", MaxConnections).Build();
        await server.StartAsync();
        await Execute(server.GetConnectionString(), $"CREATE DATABASE {Template}");

        await using (var factory = new PrismaApiFactory(For(server, Template)))
        {
            using var scope = factory.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
        }

        // O Postgres não copia um banco com conexão aberta: fecha o modelo de vez depois das migrations.
        await Execute(server.GetConnectionString(), $"ALTER DATABASE {Template} WITH ALLOW_CONNECTIONS false");
        await Execute(server.GetConnectionString(), $"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{Template}'");
        return server;
    }

    private static string For(PostgreSqlContainer server, string database) =>
        new NpgsqlConnectionStringBuilder(server.GetConnectionString()) { Database = database }.ConnectionString;

    private static async Task Execute(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
