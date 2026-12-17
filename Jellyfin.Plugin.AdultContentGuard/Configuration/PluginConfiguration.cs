using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.AdultContentGuard.Configuration;

/// <summary>Persistent plugin settings and per-user series approvals.</summary>
public sealed class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; } = true;

    /// <summary>Ratings which should trigger a confirmation. Empty means ratings are not used.</summary>
    public string[] TriggerRatings { get; set; } = ["NC-17", "TV-MA", "XXX"];

    /// <summary>Case-insensitive tags which should trigger a confirmation.</summary>
    public string[] TriggerTags { get; set; } = ["adult", "explicit", "18+", "pornographic"];

    /// <summary>Optional phrase matched against the item's name. Avoid broad terms.</summary>
    public string[] TriggerNameKeywords { get; set; } = [];

    public string WarningText { get; set; } =
        "This title has been marked as containing adult content. Do you want to continue?";

    public bool AskToRememberSeriesApproval { get; set; } = true;

    /// <summary>Allow an account to explicitly skip all guard prompts.</summary>
    public bool AllowUserOptOut { get; set; } = true;

    /// <summary>Accounts that chose to skip all guard prompts, independent of series approvals.</summary>
    public List<Guid> UsersWithGuardDisabled { get; set; } = [];

    /// <summary>Legacy XML field retained for downgrade compatibility. Never used to write Web files in v1.6.1.</summary>
    public bool MaintainWebActivation { get; set; } = false;

    public List<SeriesApproval> SeriesApprovals { get; set; } = [];

    public PluginConfiguration Copy() => new()
    {
        Enabled = Enabled,
        TriggerRatings = (TriggerRatings ?? []).ToArray(),
        TriggerTags = (TriggerTags ?? []).ToArray(),
        TriggerNameKeywords = (TriggerNameKeywords ?? []).ToArray(),
        WarningText = WarningText,
        AskToRememberSeriesApproval = AskToRememberSeriesApproval,
        MaintainWebActivation = MaintainWebActivation,
        AllowUserOptOut = AllowUserOptOut,
        UsersWithGuardDisabled = (UsersWithGuardDisabled ?? []).ToList(),
        SeriesApprovals = (SeriesApprovals ?? []).Select(x => new SeriesApproval
        {
            UserId = x.UserId, SeriesId = x.SeriesId, ApprovedUtc = x.ApprovedUtc
        }).ToList()
    };

    public PluginConfiguration()
    {
    }
}

public sealed class SeriesApproval
{
    public Guid UserId { get; set; }
    public Guid SeriesId { get; set; }
    public DateTime ApprovedUtc { get; set; }
}
