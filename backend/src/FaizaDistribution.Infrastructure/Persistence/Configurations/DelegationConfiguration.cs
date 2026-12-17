using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure;

internal sealed class DelegationConfiguration : IEntityTypeConfiguration<Delegation>
{
    public void Configure(EntityTypeBuilder<Delegation> e)
    {
        e.ToTable("Delegations", t => t.HasCheckConstraint("CK_Delegations_Period", "\"EndsAt\" > \"StartsAt\" AND \"FromUserId\" <> \"ToUserId\""));
        e.Property(x => x.Permission).HasMaxLength(60);
        e.Property(x => x.Reason).HasMaxLength(300);
        e.HasIndex(x => new { x.ToUserId, x.EndsAt });
        e.HasOne<User>().WithMany().HasForeignKey(x => x.FromUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.ToUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
    }
}
