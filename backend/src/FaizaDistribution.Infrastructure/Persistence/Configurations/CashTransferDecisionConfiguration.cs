using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class CashTransferDecisionConfiguration : IEntityTypeConfiguration<CashTransferDecision>
{
    public void Configure(EntityTypeBuilder<CashTransferDecision> builder)
    {
        builder.HasOne<CashTransfer>().WithMany().HasForeignKey(x => x.TransferId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.TransferId);
        // Один сотрудник засчитывается согласующим перевода не более одного раза даже при гонке запросов.
        builder.HasIndex(x => new { x.TransferId, x.ActorId }).IsUnique().HasFilter("\"Action\" IN ('approved','approved_level')")
            .HasDatabaseName("IX_TransferDecisions_OneApprovalPerActor");
        builder.Property(x => x.Amount).HasPrecision(18, 2);
        builder.Property(x => x.Action).HasMaxLength(20);
        builder.Property(x => x.Reason).HasMaxLength(500);
        builder.ToTable("TransferDecisions", t =>
        {
            t.HasCheckConstraint("CK_TransferDecisions_Action", "\"Action\" IN ('submitted','approved','approved_level','rejected')");
            t.HasCheckConstraint("CK_TransferDecisions_Reason", "\"Action\" <> 'rejected' OR nullif(btrim(\"Reason\"),'') IS NOT NULL");
        });
    }
}
