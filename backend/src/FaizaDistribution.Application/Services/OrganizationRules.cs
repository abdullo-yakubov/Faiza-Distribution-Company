namespace FaizaDistribution.Application;

/// <summary>Pure rules of the organization structure and delegation.</summary>
public static class OrganizationRules
{
    public static readonly TimeSpan MaxDelegation = TimeSpan.FromDays(90);

    /// <summary>
    /// True when making <paramref name="parent"/> the superior of <paramref name="node"/> would close a loop.
    /// <paramref name="parents"/> maps every node to its current superior. A loop that already exists also returns true.
    /// </summary>
    public static bool CreatesCycle<T>(T node, T? parent, IReadOnlyDictionary<T, T?> parents) where T : struct
    {
        var seen = new HashSet<T> { node };
        for (var current = parent; current is { } id; current = parents.TryGetValue(id, out var next) ? next : null)
            if (!seen.Add(id)) return true;
        return false;
    }

    /// <summary>Checks a delegation request; null means it is allowed.</summary>
    public static string? ValidateDelegation(Guid from, Guid to, string? permission, IEnumerable<string> delegatorRoles,
        DateTime startsAt, DateTime endsAt, string? reason, DateTime now)
    {
        if (from == to) return "Нельзя делегировать полномочия самому себе.";
        if (permission is null || !PermissionRegistry.Delegable(permission)) return "Это право нельзя делегировать.";
        if (!PermissionRegistry.Allows(delegatorRoles, permission)) return "Можно делегировать только собственные права.";
        if (endsAt <= startsAt || endsAt <= now) return "Срок делегирования должен заканчиваться в будущем и позже начала.";
        if (endsAt - startsAt > MaxDelegation) return "Делегирование возможно не более чем на 90 дней.";
        if (reason?.Trim() is not { Length: >= 3 and <= 300 } text || text.Contains('\0')) return "Укажите основание делегирования (от 3 до 300 символов).";
        return null;
    }
}
