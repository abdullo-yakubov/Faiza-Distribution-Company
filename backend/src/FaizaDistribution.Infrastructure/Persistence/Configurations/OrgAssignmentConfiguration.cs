using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure;

internal sealed class OrgAssignmentConfiguration : IEntityTypeConfiguration<OrgAssignment>
{
    public void Configure(EntityTypeBuilder<OrgAssignment> e)
    {
        e.ToTable("OrgAssignments", t => t.HasCheckConstraint("CK_OrgAssignments_Manager", "\"ManagerId\" IS NULL OR \"ManagerId\" <> \"UserId\""));
        e.HasKey(x => x.UserId);
        e.HasIndex(x => x.ManagerId);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.ManagerId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Position>().WithMany().HasForeignKey(x => x.PositionId).OnDelete(DeleteBehavior.Restrict);
    }
}
