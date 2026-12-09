using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class EmployeeHistoryConfiguration : IEntityTypeConfiguration<EmployeeHistory>
{
    public void Configure(EntityTypeBuilder<EmployeeHistory> builder)
    {
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Kind).HasMaxLength(20);
        builder.Property(x => x.OldValue).HasMaxLength(300);
        builder.Property(x => x.NewValue).HasMaxLength(300);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(x => new { x.UserId, x.ChangedAt });
        builder.ToTable(t => t.HasCheckConstraint("CK_EmployeeHistory_Kind", "\"Kind\" IN ('position','department','branch','status')"));
    }
}
