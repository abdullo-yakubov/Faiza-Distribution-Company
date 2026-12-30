namespace FaizaDistribution.Application;

/// <summary>PUT /counterparties/{externalId}: новые реквизиты контрагента из внешней системы.</summary>
public sealed record IntegrationCounterpartyUpdateInput(string? System, string? Name, string? Kind, string? TaxCode);
