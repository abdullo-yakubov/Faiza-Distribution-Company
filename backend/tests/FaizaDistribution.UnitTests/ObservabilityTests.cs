using FaizaDistribution.Infrastructure.Observability;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>F-034: correlation id format and Prometheus text exposition.</summary>
public sealed class ObservabilityTests
{
    [Theory]
    [InlineData("0123456789abcdef0123456789abcdef")]
    [InlineData("req-2026.12.09:42")]
    public void SafeCorrelationIdIsKept(string value) => Assert.Equal(value, CorrelationId.Resolve(value));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("short")]
    [InlineData("bad id with spaces")]
    [InlineData("line\nbreak-injection-attempt")]
    [InlineData("<script>alert(1)</script>")]
    public void UnsafeCorrelationIdIsReplaced(string? value)
    {
        var resolved = CorrelationId.Resolve(value);
        Assert.NotEqual(value, resolved);
        Assert.True(CorrelationId.IsSafe(resolved));
        Assert.Equal(32, resolved.Length);
    }

    [Fact]
    public void OversizedCorrelationIdIsReplaced() => Assert.NotEqual(new string('a', 65), CorrelationId.Resolve(new string('a', 65)));

    [Fact]
    public void RequestsAreCountedByTemplateAndHistogramIsCumulative()
    {
        using var metrics = new ApiMetrics();
        metrics.RequestStarted();
        metrics.RequestFinished("GET", "/api/cashboxes/{id:long}", 200, 0.02);
        metrics.RequestStarted();
        metrics.RequestFinished("get", "/api/cashboxes/{id:long}", 200, 0.7);
        metrics.RequestStarted();
        metrics.RequestFinished("BREW", null, 404, 0.001);

        var text = metrics.RenderPrometheus();

        Assert.Contains("# TYPE faiza_http_requests_total counter", text);
        Assert.Contains("faiza_http_requests_total{method=\"GET\",route=\"/api/cashboxes/{id:long}\",status=\"200\"} 2", text);
        Assert.Contains("faiza_http_requests_total{method=\"OTHER\",route=\"unmatched\",status=\"404\"} 1", text);
        Assert.Contains("faiza_http_request_duration_seconds_bucket{method=\"GET\",route=\"/api/cashboxes/{id:long}\",le=\"0.025\"} 1", text);
        Assert.Contains("faiza_http_request_duration_seconds_bucket{method=\"GET\",route=\"/api/cashboxes/{id:long}\",le=\"1\"} 2", text);
        Assert.Contains("faiza_http_request_duration_seconds_bucket{method=\"GET\",route=\"/api/cashboxes/{id:long}\",le=\"+Inf\"} 2", text);
        Assert.Contains("faiza_http_request_duration_seconds_count{method=\"GET\",route=\"/api/cashboxes/{id:long}\"} 2", text);
        Assert.Contains("faiza_http_requests_in_flight 0", text);
        Assert.DoesNotContain("\r", text);
    }

    [Fact]
    public void ExtraSamplesAreGroupedUnderOneHeaderAndLabelsEscaped()
    {
        using var metrics = new ApiMetrics();
        var text = metrics.RenderPrometheus(
        [
            new MetricSample("faiza_build_info", "gauge", "Build information.", 1, new Dictionary<string, string> { ["version"] = "1.0\"\\x" }),
            new MetricSample("faiza_database_up", "gauge", "Database.", 1),
            new MetricSample("faiza_database_up", "gauge", "Database.", 0, new Dictionary<string, string> { ["replica"] = "b" })
        ]);

        Assert.Contains("faiza_build_info{version=\"1.0\\\"\\\\x\"} 1", text);
        Assert.Equal(1, text.Split('\n').Count(line => line == "# TYPE faiza_database_up gauge"));
        Assert.Contains("faiza_database_up{replica=\"b\"} 0", text);
    }

    [Fact]
    public void ProcessSamplesIncludeBuildInfo()
    {
        var samples = ApiMetrics.ProcessSamples("1.0.0").ToList();
        Assert.Contains(samples, x => x.Name == "faiza_build_info" && x.Labels!["version"] == "1.0.0");
        Assert.Contains(samples, x => x.Name == "process_resident_memory_bytes" && x.Value > 0);
    }
}
