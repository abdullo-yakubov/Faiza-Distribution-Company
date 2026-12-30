using System.Runtime.CompilerServices;
using System.Xml.Linq;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>Зависимости слоёв направлены внутрь: Domain ← Application ← Infrastructure ← Api.</summary>
public class ArchitectureTests
{
    private const string Prefix = "FaizaDistribution.";

    private static readonly Dictionary<string, string[]> Allowed = new()
    {
        ["Domain"] = [],
        ["Application"] = ["Domain"],
        ["Infrastructure"] = ["Application", "Domain"],
        ["Api"] = ["Infrastructure", "Application", "Domain"]
    };

    [Theory]
    [InlineData("Domain")]
    [InlineData("Application")]
    [InlineData("Infrastructure")]
    [InlineData("Api")]
    public void Project_references_follow_the_layers(string layer)
    {
        var name = Prefix + layer;
        var project = XDocument.Load(Path.Combine(SourceRoot(), name, name + ".csproj"));
        var references = project.Descendants("ProjectReference")
            .Select(x => Path.GetFileNameWithoutExtension(x.Attribute("Include")!.Value.Replace('\\', '/')));
        Assert.Empty(references.Except(Allowed[layer].Select(x => Prefix + x)));
    }

    // Api не подключён к тестовому проекту: ему разрешены все слои, и проверять в сборке нечего.
    [Theory]
    [InlineData("Domain", typeof(Money))]
    [InlineData("Application", typeof(ShiftRules))]
    [InlineData("Infrastructure", typeof(PdfReport))]
    public void Compiled_assembly_references_follow_the_layers(string layer, Type anchor)
    {
        Assert.Equal(Prefix + layer, anchor.Assembly.GetName().Name);
        var references = anchor.Assembly.GetReferencedAssemblies().Select(x => x.Name!)
            .Where(x => x.StartsWith(Prefix, StringComparison.Ordinal));
        Assert.Empty(references.Except(Allowed[layer].Select(x => Prefix + x)));
    }

    private static string SourceRoot([CallerFilePath] string file = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(file)!, "..", "..", "src"));
}
