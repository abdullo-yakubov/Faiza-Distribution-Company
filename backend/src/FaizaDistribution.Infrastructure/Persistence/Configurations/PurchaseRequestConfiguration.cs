using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure;

internal sealed class PurchaseRequestConfiguration : IEntityTypeConfiguration<PurchaseRequest>
{
    public void Configure(EntityTypeBuilder<PurchaseRequest> e)
    {
        e.ToTable("PurchaseRequests", t => t.HasCheckConstraint("CK_PurchaseRequests_Values",
            "\"Amount\" > 0 AND \"Status\" IN ('draft','pending','approved','rejected','cancelled') AND (\"DecidedBy\" IS NULL OR \"DecidedBy\" <> \"CreatedBy\")"));
        e.Property(x => x.Number).HasMaxLength(30);
        e.Property(x => x.Title).HasMaxLength(200);
        e.Property(x => x.Justification).HasMaxLength(1000);
        e.Property(x => x.DecisionNote).HasMaxLength(500);
        e.Property(x => x.Status).HasMaxLength(20);
        e.Property(x => x.Amount).HasPrecision(18, 2);
        e.Property(x => x.Version).IsConcurrencyToken();
        e.HasIndex(x => x.Number).IsUnique();
        e.HasIndex(x => new { x.CreatedBy, x.RequestKey }).IsUnique();
        e.HasIndex(x => new { x.Status, x.BranchId });
        e.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Counterparty>().WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
