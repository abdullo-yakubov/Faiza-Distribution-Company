using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class IntegrationAcknowledgementConfiguration : IEntityTypeConfiguration<IntegrationAcknowledgement>
{
    public void Configure(EntityTypeBuilder<IntegrationAcknowledgement> builder)
    {
        builder.Property(x => x.System).HasMaxLength(40);
        builder.Property(x => x.Status).HasMaxLength(10);
        builder.Property(x => x.ExternalNumber).HasMaxLength(100);
        builder.Property(x => x.Error).HasMaxLength(1000);
        builder.HasIndex(x => new { x.System, x.EventId }).IsUnique();
        builder.HasOne<IntegrationEvent>().WithMany().HasForeignKey(x => x.EventId).HasPrincipalKey(x => x.EventId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        builder.ToTable(t => t.HasCheckConstraint("CK_IntegrationAcknowledgements_State",
            "(\"Status\" = 'accepted' AND \"ExternalNumber\" IS NOT NULL AND \"Error\" IS NULL) OR (\"Status\" = 'rejected' AND \"Error\" IS NOT NULL AND \"ExternalNumber\" IS NULL)"));
    }
}
