using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure;

internal sealed class ObjectiveConfiguration : IEntityTypeConfiguration<Objective>
{
    public void Configure(EntityTypeBuilder<Objective> e)
    {
        e.ToTable("Objectives", t => t.HasCheckConstraint("CK_Objectives_Values",
            "\"Target\" > 0 AND \"Current\" >= 0 AND \"Level\" IN ('company','department') AND \"Status\" IN ('active','achieved','cancelled')"));
        e.Property(x => x.Title).HasMaxLength(200);
        e.Property(x => x.Level).HasMaxLength(20);
        e.Property(x => x.Unit).HasMaxLength(20);
        e.Property(x => x.Status).HasMaxLength(20);
        e.Property(x => x.Target).HasPrecision(18, 2);
        e.Property(x => x.Current).HasPrecision(18, 2);
        e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
