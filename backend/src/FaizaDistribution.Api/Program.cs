using FaizaDistribution.Api.Extensions;
using FaizaDistribution.Api.Observability;
using FaizaDistribution.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.AddApiServices();
builder.AddObservability();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddHostedService<FaizaDistribution.Api.ActivityRetentionService>();

var app = builder.Build();
app.UseObservability();
app.UseApiPipeline();
await app.InitializeDatabaseAsync();
app.MapApiEndpoints();
app.MapObservabilityEndpoints();
app.Run();
