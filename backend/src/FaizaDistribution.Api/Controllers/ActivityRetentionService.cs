using FaizaDistribution.Infrastructure;
using FaizaDistribution.Application;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public sealed class ActivityRetentionService(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<ActivityRetentionService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromDays(1));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<CashDb>();
                var detailDays = Math.Clamp(configuration.GetValue<int?>("Activity:DetailDays") ?? 90, 30, 365);
                var dailyDays = Math.Clamp(configuration.GetValue<int?>("Activity:DailyDays") ?? 730, 366, 1825);
                await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"EmployeeActivitySamples\" WHERE \"At\" < {DateTime.UtcNow.AddDays(-detailDays)}", stoppingToken);
                await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"EmployeeActivityDays\" WHERE \"Day\" < {Local.Today.AddDays(-dailyDays)}", stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception error) { logger.LogError(error, "Employee activity retention failed"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
