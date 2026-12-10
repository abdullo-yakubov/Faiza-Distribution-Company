using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class EmployeeLeaveConfiguration : IEntityTypeConfiguration<EmployeeLeave>
{
    public void Configure(EntityTypeBuilder<EmployeeLeave> builder)
    {
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Kind).HasMaxLength(20);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(x => new { x.UserId, x.StartDate });
        builder.ToTable(t =>
        {
            t.HasCheckConstraint("CK_EmployeeLeaves_Kind", "\"Kind\" IN ('vacation','sick','unpaid')");
            t.HasCheckConstraint("CK_EmployeeLeaves_Dates", "\"EndDate\" >= \"StartDate\"");
        });
    }
}
