using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Automation;
using FaizaDistribution.Infrastructure.Observability;
using FaizaDistribution.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Logging.Console;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace FaizaDistribution.Api.Observability;

/// <summary>
/// F-034: correlation ids, structured log scopes, Prometheus metrics and optional OpenTelemetry export.
/// Configuration (all optional):
/// <list type="bullet">
/// <item><c>Observability:Metrics:Token</c> — separate scrape token sent as <c>X-Metrics-Token</c>; without it only an admin session reads <c>/metrics</c>.</item>
/// <item><c>Observability:Otlp:Enabled</c> (default false), <c>Observability:Otlp:Endpoint</c>, <c>Observability:Otlp:ServiceName</c> — traces and metrics over OTLP.</item>
/// </list>
/// </summary>
public static class ObservabilityExtensions
{
    public const string MetricsTokenHeader = "X-Metrics-Token";
    private const int MinimumTokenLength = 32;
    private const string AdminRole = "admin";

    public static readonly string Version =
        typeof(ObservabilityExtensions).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "unknown";

    public static WebApplicationBuilder AddObservability(this WebApplicationBuilder builder)
    {
        var services = builder.Services;
        var configuration = builder.Configuration;
        var token = configuration["Observability:Metrics:Token"];
        if (!string.IsNullOrEmpty(token) && token.Length < MinimumTokenLength)
            throw new InvalidOperationException($"Observability:Metrics:Token must be at least {MinimumTokenLength} characters.");

        services.AddSingleton<ApiMetrics>();
        // Log scopes carry CorrelationId into every JSON console line of the request.
        services.Configure<JsonConsoleFormatterOptions>(options => options.IncludeScopes = true);

        if (configuration.GetValue("Observability:Otlp:Enabled", false))
        {
            var endpoint = configuration["Observability:Otlp:Endpoint"];
            var serviceName = configuration["Observability:Otlp:ServiceName"] ?? "faiza-api";
            void Exporter(OpenTelemetry.Exporter.OtlpExporterOptions options)
            {
                if (!string.IsNullOrWhiteSpace(endpoint)) options.Endpoint = new Uri(endpoint);
            }
            services.AddOpenTelemetry()
                .ConfigureResource(resource => resource.AddService(serviceName, serviceVersion: Version))
                .WithTracing(tracing => tracing
                    .AddAspNetCoreInstrumentation(options => options.Filter = context => !IsProbe(context.Request.Path))
                    .AddSource("Npgsql")
                    .AddOtlpExporter(Exporter))
                .WithMetrics(metrics => metrics
                    .AddMeter(ApiMetrics.MeterName)
                    .AddAspNetCoreInstrumentation()
                    .AddOtlpExporter(Exporter));
        }
        return builder;
    }

    /// <summary>Must run first: the correlation id is then visible to the exception handler, logs and audit rows.</summary>
    public static WebApplication UseObservability(this WebApplication app)
    {
        app.UseMiddleware<ObservabilityMiddleware>();
        return app;
    }

    public static WebApplication MapObservabilityEndpoints(this WebApplication app)
    {
        // Not anonymous: an admin session or the configured scrape token. Nginx/Caddy do not proxy /metrics.
        app.MapGet("/metrics", [AllowAnonymous] async (HttpContext context, ApiMetrics metrics, IConfiguration configuration,
            CashDb db, BackupService backups, ServerErrorCounter errors, CancellationToken ct) =>
        {
            if (!MayReadMetrics(context, configuration["Observability:Metrics:Token"]))
                return context.User.Identity?.IsAuthenticated == true ? Results.StatusCode(StatusCodes.Status403Forbidden) : Results.Unauthorized();

            var samples = new List<MetricSample>(ApiMetrics.ProcessSamples(Version))
            {
                new("faiza_unhandled_exceptions_total", "counter", "Unhandled server exceptions since start.", errors.Total),
                new("faiza_database_up", "gauge", "1 when PostgreSQL accepts connections.", await DatabaseUp(db, ct) ? 1 : 0)
            };
            var backup = await backups.StatusAsync(ct);
            if (backup.LastSuccessfulAt is { } last)
                samples.Add(new("faiza_backup_last_success_timestamp_seconds", "gauge", "Last successful backup, Unix seconds.",
                    new DateTimeOffset(DateTime.SpecifyKind(last, DateTimeKind.Utc)).ToUnixTimeSeconds()));
            samples.Add(new("faiza_backup_last_failed", "gauge", "1 when the last backup attempt failed.", backup.Status == "failed" ? 1 : 0));
            return Results.Text(metrics.RenderPrometheus(samples), "text/plain; version=0.0.4; charset=utf-8");
        }).WithTags("Observability");
        return app;
    }

    /// <summary>Admin session, or a constant-time match of the configured scrape token. Never anonymous.</summary>
    public static bool MayReadMetrics(HttpContext context, string? configuredToken)
    {
        if (context.User.Identity?.IsAuthenticated == true && context.User.IsInRole(AdminRole)) return true;
        if (string.IsNullOrEmpty(configuredToken)) return false;
        var presented = context.Request.Headers[MetricsTokenHeader].ToString();
        return presented.Length > 0 && CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(presented)), SHA256.HashData(Encoding.UTF8.GetBytes(configuredToken)));
    }

    private static async Task<bool> DatabaseUp(CashDb db, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(3));
        try { return await db.Database.CanConnectAsync(timeout.Token); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return false; }
    }

    private static bool IsProbe(PathString path) => path.StartsWithSegments("/health") || path.StartsWithSegments("/metrics");
}

/// <summary>
/// Assigns the correlation id (incoming <c>X-Correlation-Id</c> in a safe format, otherwise new), uses it as
/// <see cref="HttpContext.TraceIdentifier"/> (so <c>X-Request-Id</c>, request logs and audit <c>CorrelationId</c> match),
/// echoes it in the response even after the exception handler clears headers, and records request metrics.
/// </summary>
public sealed class ObservabilityMiddleware(RequestDelegate next, ApiMetrics metrics, ILogger<ObservabilityMiddleware> log)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var id = CorrelationId.Resolve(context.Request.Headers[CorrelationId.Header].ToString());
        context.TraceIdentifier = id;
        context.Response.OnStarting(() =>
        {
            context.Response.Headers[CorrelationId.Header] = id;
            return Task.CompletedTask;
        });
        Activity.Current?.SetTag("faiza.correlation_id", id);

        // Routing runs before user middleware, so the template is known here; the exception handler later clears it.
        var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText;
        var started = Stopwatch.GetTimestamp();
        metrics.RequestStarted();
        var status = 0;
        using var scope = log.BeginScope(new Dictionary<string, object> { ["CorrelationId"] = id });
        try
        {
            await next(context);
            status = context.Response.StatusCode;
        }
        catch
        {
            status = StatusCodes.Status500InternalServerError;
            throw;
        }
        finally
        {
            metrics.RequestFinished(context.Request.Method, route, status, Stopwatch.GetElapsedTime(started).TotalSeconds);
        }
    }
}
