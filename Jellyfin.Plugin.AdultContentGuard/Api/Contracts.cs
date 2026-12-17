using System.Text.Json.Serialization;

namespace Jellyfin.Plugin.AdultContentGuard.Api;

// Jellyfin's default API serializer emits PascalCase. Pin the plugin's own wire
// contract explicitly so the JavaScript client (and external callers) agree.
public sealed record GuardCheckResponse(
    [property: JsonPropertyName("requiresConfirmation")] bool RequiresConfirmation,
    [property: JsonPropertyName("seriesAlreadyApproved")] bool SeriesAlreadyApproved,
    [property: JsonPropertyName("itemId")] Guid ItemId,
    [property: JsonPropertyName("seriesId")] Guid? SeriesId,
    [property: JsonPropertyName("itemName")] string ItemName,
    [property: JsonPropertyName("officialRating")] string? OfficialRating,
    [property: JsonPropertyName("matchedReasons")] string[] MatchedReasons,
    [property: JsonPropertyName("warningText")] string WarningText,
    [property: JsonPropertyName("canRememberSeries")] bool CanRememberSeries,
    [property: JsonPropertyName("canSkipAllWarnings")] bool CanSkipAllWarnings,
    [property: JsonPropertyName("skipsAllWarnings")] bool SkipsAllWarnings);

public sealed record ApprovalRequest(
    [property: JsonPropertyName("seriesId")] Guid SeriesId,
    [property: JsonPropertyName("approved")] bool Approved);

public sealed record ApprovalResponse(
    [property: JsonPropertyName("saved")] bool Saved,
    [property: JsonPropertyName("seriesId")] Guid SeriesId);

/// <summary>An approval visible only to its owner. Missing or inaccessible series have no name.</summary>
public sealed record ApprovalDetails(
    [property: JsonPropertyName("seriesId")] Guid SeriesId,
    [property: JsonPropertyName("seriesName")] string? SeriesName,
    [property: JsonPropertyName("approvedUtc")] DateTime ApprovedUtc,
    [property: JsonPropertyName("available")] bool Available);

public sealed record BulkRevocationResponse(
    [property: JsonPropertyName("revokedCount")] int RevokedCount);

public sealed record SeriesApprovalState(
    [property: JsonPropertyName("seriesId")] Guid SeriesId,
    [property: JsonPropertyName("seriesName")] string SeriesName,
    [property: JsonPropertyName("approved")] bool Approved,
    [property: JsonPropertyName("canSave")] bool CanSave,
    [property: JsonPropertyName("approvedUtc")] DateTime? ApprovedUtc);


// An explicit boolean is required; an omitted preference must not disable the guard.
public sealed record UserPreferenceRequest(
    [property: JsonPropertyName("skipAllWarnings")] bool? SkipAllWarnings);

public sealed record UserPreferenceResponse(
    [property: JsonPropertyName("skipAllWarnings")] bool SkipAllWarnings,
    [property: JsonPropertyName("canSkipAllWarnings")] bool CanSkipAllWarnings,
    [property: JsonPropertyName("guardEnabled")] bool GuardEnabled,
    [property: JsonPropertyName("effectiveGuardEnabled")] bool EffectiveGuardEnabled);
