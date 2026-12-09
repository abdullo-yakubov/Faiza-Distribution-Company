using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class CashTransferConfiguration : IEntityTypeConfiguration<CashTransfer>
{
    public void Configure(EntityTypeBuilder<CashTransfer> builder)
    {
        builder.Property(x => x.Amount).HasPrecision(18, 2);
        builder.HasIndex(x => new { x.CreatedBy, x.RequestKey }).IsUnique();
        builder.HasIndex(x => x.Number).IsUnique().HasFilter("\"Number\" IS NOT NULL");
        builder.HasOne<Cashbox>().WithMany().HasForeignKey(x => x.SourceCashboxId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Cashbox>().WithMany().HasForeignKey(x => x.TargetCashboxId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CashOperation>().WithMany().HasForeignKey(x => x.SourceOperationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CashOperation>().WithMany().HasForeignKey(x => x.TargetOperationId).OnDelete(DeleteBehavior.Restrict);
        // V11 (F-002): существующие переводы уже проведены, поэтому значение по умолчанию — posted.
        builder.Property(x => x.Status).HasMaxLength(20).HasDefaultValue("posted");
        builder.Property(x => x.RejectionReason).HasMaxLength(500);
        builder.HasIndex(x => x.Status).HasFilter("\"Status\" = 'pending_approval'").HasDatabaseName("IX_Transfers_Pending");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.DecidedBy).OnDelete(DeleteBehavior.Restrict);
        builder
            .ToTable(t =>
            {
                t.HasCheckConstraint("CK_CashTransfers_Values", "\"SourceCashboxId\" <> \"TargetCashboxId\" AND \"Amount\" > 0");
                t.HasCheckConstraint("CK_Transfers_Status", "\"Status\" IN ('pending_approval','posted','rejected') AND \"RequiredApprovals\" BETWEEN 0 AND 3");
                // Самосогласование и самоотклонение запрещены и на уровне базы.
                t.HasCheckConstraint("CK_Transfers_IndependentDecision", "\"DecidedBy\" IS NULL OR \"DecidedBy\" <> \"CreatedBy\"");
                t.HasCheckConstraint("CK_Transfers_Rejection", "\"Status\" <> 'rejected' OR (nullif(btrim(\"RejectionReason\"),'') IS NOT NULL AND \"DecidedBy\" IS NOT NULL)");
                t.HasCheckConstraint("CK_Transfers_PendingUnposted", "\"Status\" = 'posted' OR (\"SourceOperationId\" IS NULL AND \"TargetOperationId\" IS NULL)");
            });
    }
}
