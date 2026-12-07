using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class FinancialPeriodConfiguration : IEntityTypeConfiguration<FinancialPeriod>
{
    public void Configure(EntityTypeBuilder<FinancialPeriod> builder)
    {
        builder.HasIndex(x => new { x.BranchId, x.StartDate, x.EndDate });
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.ClosedBy).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.ReopenedBy).OnDelete(DeleteBehavior.Restrict);
        builder.Property(x => x.Kind).HasMaxLength(20);
        builder.Property(x => x.Status).HasMaxLength(20);
        builder.Property(x => x.ClosingNote).HasMaxLength(500);
        builder.Property(x => x.ReopenReason).HasMaxLength(500);
        builder.ToTable(t =>
        {
            t.HasCheckConstraint("CK_FinancialPeriods_Range", "\"EndDate\" >= \"StartDate\"");
            t.HasCheckConstraint("CK_FinancialPeriods_Status", "\"Status\" IN ('closed','reopened')");
            t.HasCheckConstraint("CK_FinancialPeriods_Kind", "\"Kind\" IN ('day','month','custom')");
        });
    }
}
