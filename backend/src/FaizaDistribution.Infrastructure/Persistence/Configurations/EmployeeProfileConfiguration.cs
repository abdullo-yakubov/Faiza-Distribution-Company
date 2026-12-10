using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FaizaDistribution.Infrastructure.Persistence.Configurations;

internal sealed class EmployeeProfileConfiguration : IEntityTypeConfiguration<EmployeeProfile>
{
    public void Configure(EntityTypeBuilder<EmployeeProfile> builder)
    {
        builder.HasKey(x => x.UserId);
        builder.Property(x => x.Phone).HasMaxLength(20);
        builder.Property(x => x.Phone2).HasMaxLength(20);
        builder.Property(x => x.PersonalEmail).HasMaxLength(254);
        builder.Property(x => x.Address).HasMaxLength(300);
        builder.Property(x => x.EmergencyName).HasMaxLength(160);
        builder.Property(x => x.EmergencyPhone).HasMaxLength(20);
        builder.Property(x => x.EmergencyRelation).HasMaxLength(60);
        builder.Property(x => x.PassportProtected).HasMaxLength(1000);
        builder.Property(x => x.TaxIdProtected).HasMaxLength(1000);
        builder.Property(x => x.SalaryProtected).HasMaxLength(1000);
        builder.Property(x => x.Position).HasMaxLength(120);
        builder.Property(x => x.Department).HasMaxLength(120);
        builder.Property(x => x.ContractType).HasMaxLength(20);
        builder.Property(x => x.EmploymentStatus).HasMaxLength(20);
        builder.Property(x => x.DismissalReason).HasMaxLength(500);
        builder.Property(x => x.Education).HasMaxLength(8000);
        builder.Property(x => x.Experience).HasMaxLength(8000);
        builder.Property(x => x.Skills).HasMaxLength(2000);
        builder.HasOne<User>().WithOne().HasForeignKey<EmployeeProfile>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.BranchId);
        builder.HasIndex(x => x.EmploymentStatus);
        builder.ToTable(t =>
        {
            t.HasCheckConstraint("CK_EmployeeProfiles_ContractType", "\"ContractType\" IN ('permanent','fixed_term','part_time','contractor')");
            t.HasCheckConstraint("CK_EmployeeProfiles_Status", "\"EmploymentStatus\" IN ('active','on_leave','dismissed')");
        });
    }
}
