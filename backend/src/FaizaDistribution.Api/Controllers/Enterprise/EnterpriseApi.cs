using FaizaDistribution.Application;

namespace FaizaDistribution.Api;

// V1.0.1: organization, access center, delegation, strategy, procurement requests, command centers and driver workspace.
public static partial class EnterpriseApi
{
    public static void MapEnterpriseApi(this WebApplication app)
    {
        MapOrganization(app);
        MapDelegations(app);
        MapStrategy(app);
        MapPurchaseRequests(app);
        MapAccessCenter(app);
        MapCommandCenter(app);
        MapProcesses(app);
        MapMyTrips(app);
    }

    static string Text(string? value, int min, int max, string error) =>
        value?.Trim() is { } text && text.Length >= min && text.Length <= max && !text.Contains('\0') ? text : throw new BusinessException(error, 400);
}
