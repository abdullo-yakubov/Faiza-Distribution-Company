namespace FaizaDistribution.Application;

/// <summary>A person whose authority may cover a decision: the approver or somebody who delegated to the approver.</summary>
public sealed record ApprovalPrincipal(Guid UserId, IReadOnlyCollection<string> Roles);

/// <summary>
/// Purchase request approval. Unlike cash approvals it fails closed: without a configured "authority" limit
/// nobody can approve. A personal limit replaces the limits of the person's roles.
/// </summary>
public static class PurchaseApprovalRules
{
    /// <summary>The highest amount the principal may approve; null when no limit is configured.</summary>
    public static decimal? Limit(IEnumerable<ApprovalLimitRule> rules, ApprovalPrincipal principal)
    {
        var authority = rules.Where(r => r.Kind == ApprovalPolicyRules.Authority).ToList();
        var personal = authority.Where(r => r.Scope == "user" && r.UserId == principal.UserId).ToList();
        var applicable = personal.Count > 0 ? personal : authority.Where(r => r.Scope == "role" && r.Role is not null && principal.Roles.Contains(r.Role)).ToList();
        return applicable.Count == 0 ? null : applicable.Max(r => r.Threshold);
    }

    public static bool Covers(IEnumerable<ApprovalLimitRule> rules, ApprovalPrincipal principal, decimal amount) =>
        Limit(rules, principal) is { } limit && amount <= limit;
}
