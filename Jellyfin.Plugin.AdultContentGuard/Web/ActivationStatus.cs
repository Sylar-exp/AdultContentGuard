using System.Text.Json.Serialization;
namespace Jellyfin.Plugin.AdultContentGuard.Web;

public sealed record ActivationStatus(
    [property: JsonPropertyName("mode")] string Mode,
    [property: JsonPropertyName("active")] bool Active,
    [property: JsonPropertyName("message")] string Message,
    [property: JsonPropertyName("backupPath")] string? BackupPath,
    [property: JsonPropertyName("legacyFilesPresent")] bool? LegacyFilesPresent,
    [property: JsonPropertyName("indexServed")] bool IndexServed,
    [property: JsonPropertyName("configServed")] bool ConfigServed);
