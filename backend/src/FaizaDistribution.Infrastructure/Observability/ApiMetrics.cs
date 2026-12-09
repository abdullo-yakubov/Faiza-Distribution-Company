using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Globalization;
using System.Text;

namespace FaizaDistribution.Infrastructure.Observability;

/// <summary>One extra gauge or counter value rendered by the metrics endpoint (database, backups, process).</summary>
public sealed record MetricSample(string Name, string Type, string Help, double Value, IReadOnlyDictionary<string, string>? Labels = null);

/// <summary>
/// HTTP metrics of the API (F-034). Values go to a <see cref="Meter"/> (exportable over OTLP when enabled)
/// and to an in-process aggregate rendered in the Prometheus text format by <c>/metrics</c>, so no
/// pre-release exporter package is needed. Route labels use the endpoint template, never the raw path,
/// to keep cardinality bounded.
/// </summary>
public sealed class ApiMetrics : IDisposable
{
    public const string MeterName = "FaizaDistribution.Api";
    public const string UnmatchedRoute = "unmatched";

    /// <summary>Histogram bucket bounds in seconds; the read target is p95 ≤ 0.5 s, writes ≤ 1 s.</summary>
    public static readonly double[] Buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

    private static readonly HashSet<string> KnownMethods = new(StringComparer.OrdinalIgnoreCase)
        { "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS" };

    private readonly Meter meter = new(MeterName);
    private readonly Counter<long> requestCounter;
    private readonly Histogram<double> durationHistogram;
    private readonly ConcurrentDictionary<(string Method, string Route, int Status), long> requests = new();
    private readonly ConcurrentDictionary<(string Method, string Route), Distribution> durations = new();
    private long inFlight;

    public ApiMetrics()
    {
        requestCounter = meter.CreateCounter<long>("faiza.http.requests", description: "HTTP requests handled by the API");
        durationHistogram = meter.CreateHistogram<double>("faiza.http.request.duration", "s", "HTTP request duration");
        meter.CreateObservableUpDownCounter("faiza.http.requests.in_flight", () => Interlocked.Read(ref inFlight));
    }

    public long InFlight => Interlocked.Read(ref inFlight);

    public void RequestStarted() => Interlocked.Increment(ref inFlight);

    public void RequestFinished(string method, string? route, int status, double seconds)
    {
        Interlocked.Decrement(ref inFlight);
        var m = NormalizeMethod(method);
        var r = string.IsNullOrWhiteSpace(route) ? UnmatchedRoute : route;
        requests.AddOrUpdate((m, r, status), 1, (_, value) => value + 1);
        durations.GetOrAdd((m, r), _ => new Distribution()).Observe(seconds);
        var tags = new TagList { { "http.request.method", m }, { "http.route", r }, { "http.response.status_code", status } };
        requestCounter.Add(1, tags);
        durationHistogram.Record(seconds, tags);
    }

    public static string NormalizeMethod(string method) => KnownMethods.Contains(method) ? method.ToUpperInvariant() : "OTHER";

    /// <summary>Prometheus text exposition format 0.0.4.</summary>
    public string RenderPrometheus(IEnumerable<MetricSample>? extra = null)
    {
        var text = new StringBuilder();
        Header(text, "faiza_http_requests_total", "counter", "HTTP requests handled by the API.");
        foreach (var ((method, route, status), count) in requests.OrderBy(x => x.Key.Route, StringComparer.Ordinal).ThenBy(x => x.Key.Method).ThenBy(x => x.Key.Status))
            Line(text, "faiza_http_requests_total", Labels(("method", method), ("route", route), ("status", status.ToString(CultureInfo.InvariantCulture))), count);

        Header(text, "faiza_http_request_duration_seconds", "histogram", "HTTP request duration in seconds.");
        foreach (var ((method, route), distribution) in durations.OrderBy(x => x.Key.Route, StringComparer.Ordinal).ThenBy(x => x.Key.Method))
        {
            var snapshot = distribution.Snapshot();
            long cumulative = 0;
            for (var i = 0; i < Buckets.Length; i++)
            {
                cumulative += snapshot.Counts[i];
                Line(text, "faiza_http_request_duration_seconds_bucket", Labels(("method", method), ("route", route), ("le", Format(Buckets[i]))), cumulative);
            }
            Line(text, "faiza_http_request_duration_seconds_bucket", Labels(("method", method), ("route", route), ("le", "+Inf")), snapshot.Total);
            Line(text, "faiza_http_request_duration_seconds_sum", Labels(("method", method), ("route", route)), snapshot.Sum);
            Line(text, "faiza_http_request_duration_seconds_count", Labels(("method", method), ("route", route)), snapshot.Total);
        }

        Header(text, "faiza_http_requests_in_flight", "gauge", "HTTP requests being processed.");
        Line(text, "faiza_http_requests_in_flight", "", InFlight);

        foreach (var group in (extra ?? []).GroupBy(x => x.Name))
        {
            var first = group.First();
            Header(text, first.Name, first.Type, first.Help);
            foreach (var sample in group)
                Line(text, sample.Name, sample.Labels is null ? "" : Labels(sample.Labels.Select(x => (x.Key, x.Value)).ToArray()), sample.Value);
        }
        return text.ToString();
    }

    /// <summary>Process-level samples (memory, GC, CPU, uptime) that every scrape includes.</summary>
    public static IEnumerable<MetricSample> ProcessSamples(string version)
    {
        using var process = Process.GetCurrentProcess();
        yield return new("faiza_build_info", "gauge", "Build information.", 1, new Dictionary<string, string> { ["version"] = version });
        yield return new("process_start_time_seconds", "gauge", "Process start time, Unix seconds.", new DateTimeOffset(process.StartTime.ToUniversalTime()).ToUnixTimeSeconds());
        yield return new("process_cpu_seconds_total", "counter", "Total user and system CPU time, seconds.", process.TotalProcessorTime.TotalSeconds);
        yield return new("process_resident_memory_bytes", "gauge", "Resident memory size, bytes.", process.WorkingSet64);
        yield return new("dotnet_gc_heap_bytes", "gauge", "Managed heap size, bytes.", GC.GetTotalMemory(false));
        yield return new("dotnet_threadpool_threads", "gauge", "Thread pool threads.", ThreadPool.ThreadCount);
    }

    public static string EscapeLabel(string value) =>
        value.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("\"", "\\\"", StringComparison.Ordinal).Replace("\n", "\\n", StringComparison.Ordinal);

    private static string Labels(params (string Name, string Value)[] labels) =>
        "{" + string.Join(",", labels.Select(x => $"{x.Name}=\"{EscapeLabel(x.Value)}\"")) + "}";

    private static void Header(StringBuilder text, string name, string type, string help) =>
        text.Append("# HELP ").Append(name).Append(' ').Append(help.Replace("\\", "\\\\").Replace("\n", "\\n")).Append('\n')
            .Append("# TYPE ").Append(name).Append(' ').Append(type).Append('\n');

    private static void Line(StringBuilder text, string name, string labels, double value) =>
        text.Append(name).Append(labels).Append(' ').Append(Format(value)).Append('\n');

    private static string Format(double value) =>
        double.IsPositiveInfinity(value) ? "+Inf" : double.IsNaN(value) ? "NaN" : value.ToString("R", CultureInfo.InvariantCulture);

    public void Dispose() => meter.Dispose();

    private sealed class Distribution
    {
        private readonly object gate = new();
        private readonly long[] counts = new long[Buckets.Length];
        private long total;
        private double sum;

        public void Observe(double seconds)
        {
            lock (gate)
            {
                total++;
                sum += seconds;
                var index = Array.FindIndex(Buckets, bound => seconds <= bound);
                if (index >= 0) counts[index]++;
            }
        }

        public (long[] Counts, long Total, double Sum) Snapshot()
        {
            lock (gate) return ((long[])counts.Clone(), total, sum);
        }
    }
}
