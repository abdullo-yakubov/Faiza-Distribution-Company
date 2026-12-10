using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class IntegrationClientConfiguration : IEntityTypeConfiguration<IntegrationClient>
{
    public void Configure(EntityTypeBuilder<IntegrationClient> builder)
    {
        builder.Property(x => x.ClientId).HasMaxLength(40);
        builder.Property(x => x.Name).HasMaxLength(100);
        builder.Property(x => x.System).HasMaxLength(40);
        builder.Property(x => x.SecretHash).HasMaxLength(64);
        builder.Property(x => x.PreviousSecretHash).HasMaxLength(64);
        builder.Property(x => x.SecretHint).HasMaxLength(8);
        builder.HasIndex(x => x.ClientId).IsUnique();
        builder.HasIndex(x => x.ServiceUserId);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.ServiceUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        builder.ToTable(t =>
        {
            t.HasCheckConstraint("CK_IntegrationClients_RateLimit", "\"RateLimitPerMinute\" BETWEEN 1 AND 1000");
            // Прежний секрет существует только вместе со сроком его действия.
            t.HasCheckConstraint("CK_IntegrationClients_Rotation", "(\"PreviousSecretHash\" IS NULL) = (\"PreviousSecretExpiresAt\" IS NULL)");
        });
    }
}
