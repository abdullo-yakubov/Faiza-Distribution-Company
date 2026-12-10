namespace FaizaDistribution.Domain;

/// <summary>Загруженный документ сотрудника (резюме в PDF). Версии не перезаписываются: актуальна последняя загрузка.</summary>
public class EmployeeDocument
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = "resume";
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "application/pdf";
    public byte[] Data { get; set; } = [];
    public string Sha256 { get; set; } = "";
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
    public Guid? UploadedBy { get; set; }
}
