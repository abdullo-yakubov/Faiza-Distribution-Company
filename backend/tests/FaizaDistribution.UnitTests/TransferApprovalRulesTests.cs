using FaizaDistribution.Application;
using Xunit;

public class TransferApprovalRulesTests
{
    [Theory]
    // Порог не задан, политика молчит — прямое проведение (обратная совместимость V10).
    [InlineData(100, null, 0, false, TransferRoute.Direct)]
    [InlineData(99.99, "100", 0, false, TransferRoute.Direct)]
    // От порога включительно — только через согласование.
    [InlineData(100, "100", 0, false, TransferRoute.Approval)]
    [InlineData(5000, "100", 0, false, TransferRoute.Approval)]
    // Политика расходов требует согласования: прямое проведение запрещено, явная отправка разрешена.
    [InlineData(1, null, 1, false, TransferRoute.Blocked)]
    [InlineData(1, null, 1, true, TransferRoute.Approval)]
    // Автор может добровольно отправить на согласование и малую сумму.
    [InlineData(1, null, 0, true, TransferRoute.Approval)]
    public void Route_respects_threshold_policy_and_request(decimal amount, string? threshold, int levels, bool submit, TransferRoute expected) =>
        Assert.Equal(expected, TransferApprovalRules.Route(amount, threshold is null ? null : decimal.Parse(threshold, System.Globalization.CultureInfo.InvariantCulture), levels, submit));

    [Fact]
    public void Self_approval_is_forbidden()
    {
        var author = Guid.NewGuid();
        Assert.False(TransferApprovalRules.CanDecide(author, author));
        Assert.False(TransferApprovalRules.CanDecide(author, Guid.Empty));
        Assert.True(TransferApprovalRules.CanDecide(author, Guid.NewGuid()));
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 1)]
    [InlineData(2, 2)]
    [InlineData(7, 3)]
    public void Required_approvals_are_clamped(int levels, int expected) => Assert.Equal(expected, TransferApprovalRules.RequiredApprovals(levels));

    [Theory]
    [InlineData(1, 1, true)]
    [InlineData(1, 2, false)]
    [InlineData(2, 2, true)]
    [InlineData(1, 0, true)]
    public void Posting_waits_for_all_levels(int valid, int required, bool expected) => Assert.Equal(expected, TransferApprovalRules.ReadyToPost(valid, required));

    [Fact]
    public void Rejection_requires_reason()
    {
        Assert.NotNull(TransferApprovalRules.ValidateReason(null, required: true));
        Assert.NotNull(TransferApprovalRules.ValidateReason("   ", required: true));
        Assert.NotNull(TransferApprovalRules.ValidateReason(new string('x', 501), required: false));
        Assert.NotNull(TransferApprovalRules.ValidateReason("a\0b", required: false));
        Assert.Null(TransferApprovalRules.ValidateReason("Нет основания", required: true));
        Assert.Null(TransferApprovalRules.ValidateReason(null, required: false));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("1000", true)]
    [InlineData("0.01", true)]
    [InlineData("0", false)]
    [InlineData("-5", false)]
    [InlineData("1.001", false)]
    public void Threshold_must_be_positive_money(string? value, bool expected) =>
        Assert.Equal(expected, TransferApprovalRules.ValidThreshold(value is null ? null : decimal.Parse(value, System.Globalization.CultureInfo.InvariantCulture)));

    [Theory]
    [InlineData("pending_approval", "posted", true)]
    [InlineData("pending_approval", "rejected", true)]
    [InlineData("pending_approval", "pending_approval", false)]
    // Решение окончательно: проведённый нельзя отклонить, отклонённый нельзя провести или вернуть в черновик.
    [InlineData("posted", "rejected", false)]
    [InlineData("posted", "pending_approval", false)]
    [InlineData("rejected", "posted", false)]
    [InlineData("rejected", "pending_approval", false)]
    [InlineData(null, "posted", false)]
    [InlineData("pending_approval", "draft", false)]
    public void Status_transitions_are_one_way(string? from, string to, bool expected) =>
        Assert.Equal(expected, TransferApprovalRules.CanTransition(from, to));

    [Fact]
    public void Threshold_boundary_is_inclusive_and_zero_disables_it()
    {
        Assert.Equal(TransferRoute.Approval, TransferApprovalRules.Route(1000m, 1000m, 0, false));
        Assert.Equal(TransferRoute.Direct, TransferApprovalRules.Route(999.99m, 1000m, 0, false));
        Assert.Equal(TransferRoute.Direct, TransferApprovalRules.Route(1000m, 0m, 0, false));
    }
}
