using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// V10.1.2 (F-10): исходный текст не должен содержать нулевых байтов. Настоящий NUL в OpeningEndpoints.cs
/// заставлял Git считать файл двоичным и скрывал изменения из diff и ревью. Символ записывается как '\0'.
/// </summary>
public class SourceHygieneTests
{
    private static readonly string[] Extensions = [".cs", ".js", ".jsx", ".mjs", ".json", ".md", ".yml", ".sql", ".conf"];
    private static readonly string[] Skipped = ["bin", "obj", "node_modules", "dist", ".git", ".runtime"];

    [Fact]
    public void Tracked_source_folders_contain_no_nul_bytes()
    {
        var root = RepositoryRoot();
        Assert.NotNull(root);
        var offenders = new List<string>();
        foreach (var folder in new[] { "backend", "frontend", "tests", "scripts", "docs", "deploy", ".github" })
        {
            var path = Path.Combine(root!, folder);
            if (!Directory.Exists(path)) continue;
            foreach (var file in Directory.EnumerateFiles(path, "*", SearchOption.AllDirectories))
            {
                if (!Extensions.Contains(Path.GetExtension(file), StringComparer.OrdinalIgnoreCase)) continue;
                var parts = Path.GetRelativePath(root!, file).Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                if (parts.Any(p => Skipped.Contains(p, StringComparer.OrdinalIgnoreCase))) continue;
                if (File.ReadAllBytes(file).Contains((byte)0)) offenders.Add(Path.GetRelativePath(root!, file));
            }
        }
        Assert.True(offenders.Count == 0, "NUL byte in: " + string.Join(", ", offenders));
    }

    [Fact]
    public void Opening_basis_check_uses_escaped_nul_character()
    {
        var file = Path.Combine(RepositoryRoot()!, "backend", "src", "FaizaDistribution.Api", "Controllers", "OpeningEndpoints.cs");
        var text = File.ReadAllText(file);
        Assert.Contains("basis?.Contains('\\0') == true", text);
    }

    private static string? RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "backend", "FaizaDistribution.sln"))) return dir.FullName;
        return null;
    }
}
