using Jellyfin.Plugin.AdultContentGuard.Configuration;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.AdultContentGuard.Api;

/// <summary>Authenticated metadata check and per-user approval endpoints.</summary>
[ApiController]
[Authorize]
[Route("AdultContentGuard")]
public sealed class ContentGuardController(ILibraryManager libraryManager) : ControllerBase
{
    /// <summary>Public static client bootstrap; no user data is exposed here.</summary>
    [HttpGet("ClientScript")]
    [AllowAnonymous]
    public IActionResult ClientScript()
    {
        var stream = typeof(ContentGuardController).Assembly.GetManifestResourceStream(
            "Jellyfin.Plugin.AdultContentGuard.Web.adult-content-guard.js");
        if (stream is null) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return File(stream, "application/javascript; charset=utf-8");
    }

    /// <summary>Resolve the series on the server, never trust a client-supplied series ID.</summary>
    [HttpGet("Check")]
    public ActionResult<GuardCheckResponse> Check([FromQuery] Guid itemId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        if (itemId == Guid.Empty) return BadRequest();
        var item = libraryManager.GetItemById<BaseItem>(itemId, userId);
        if (item is null) return NotFound();
        var series = item switch
        {
            Episode episode => episode.Series,
            Series ownSeries => ownSeries,
            _ => null
        };
        if (series is not null)
            series = libraryManager.GetItemById<Series>(series.Id, userId);
        Guid? seriesId = series?.Id;
        Response.Headers.CacheControl = "no-store";
        lock (plugin)
        {
            var config = plugin.Configuration;
            var preference = GetPreference(config, userId);
            var reasons = new List<string>();
            if (config.Enabled)
            {
                reasons.AddRange(DetectReasons(item, config, "Item"));
                if (series is not null && series.Id != item.Id)
                    reasons.AddRange(DetectReasons(series, config, "Series"));
            }
            var approved = seriesId.HasValue && config.AskToRememberSeriesApproval &&
                config.SeriesApprovals.Any(x => x.UserId == userId && x.SeriesId == seriesId.Value);
            return Ok(new GuardCheckResponse(
                preference.EffectiveGuardEnabled && reasons.Count > 0 && !approved,
                approved, itemId, seriesId, item.Name ?? "Unknown title",
                item.OfficialRating, reasons.Distinct(StringComparer.OrdinalIgnoreCase).ToArray(),
                config.WarningText, config.Enabled && config.AskToRememberSeriesApproval && seriesId.HasValue,
                preference.CanSkipAllWarnings, preference.GuardEnabled && !preference.EffectiveGuardEnabled));
        }
    }

    /// <summary>Read the authenticated account's global warning preference.</summary>
    [HttpGet("Preference")]
    public ActionResult<UserPreferenceResponse> GetUserPreference()
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        Response.Headers.CacheControl = "no-store";
        lock (plugin) return Ok(GetPreference(plugin.Configuration, userId));
    }

    /// <summary>Explicitly opt out of prompts or re-enable them for the signed-in account.</summary>
    [HttpPut("Preference")]
    public ActionResult<UserPreferenceResponse> SetUserPreference([FromBody] UserPreferenceRequest request)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        if (request.SkipAllWarnings is null) return BadRequest("skipAllWarnings is required.");

        lock (plugin)
        {
            var config = plugin.Configuration.Copy();
            var before = GetPreference(config, userId);
            if (request.SkipAllWarnings.Value && !before.CanSkipAllWarnings)
                return Conflict("Account-wide opt-out is not currently allowed.");

            if (before.SkipAllWarnings != request.SkipAllWarnings.Value)
            {
                config.UsersWithGuardDisabled.RemoveAll(id => id == userId);
                if (request.SkipAllWarnings.Value) config.UsersWithGuardDisabled.Add(userId);
                // Persist atomically through the same lock as series approvals and admin changes.
                plugin.UpdateConfiguration(config);
            }

            Response.Headers.CacheControl = "no-store";
            return Ok(GetPreference(config, userId));
        }
    }

    private static UserPreferenceResponse GetPreference(PluginConfiguration config, Guid userId)
    {
        var skip = (config.UsersWithGuardDisabled ?? []).Contains(userId);
        var canSkip = config.Enabled && config.AllowUserOptOut;
        return new UserPreferenceResponse(skip, canSkip, config.Enabled,
            config.Enabled && !(config.AllowUserOptOut && skip));
    }

    /// <summary>List only the authenticated user's own remembered series.</summary>
    [HttpGet("Approval")]
    public ActionResult<Guid[]> ListApprovals()
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        lock (plugin)
            return Ok(plugin.Configuration.SeriesApprovals.Where(x => x.UserId == userId)
                .Select(x => x.SeriesId).Distinct().ToArray());
    }

    /// <summary>Return approval state for a series accessible to the authenticated user.</summary>
    [HttpGet("Approval/Series")]
    public ActionResult<SeriesApprovalState> GetSeriesApproval([FromQuery] Guid seriesId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        if (seriesId == Guid.Empty) return BadRequest();
        var series = libraryManager.GetItemById<Series>(seriesId, userId);
        if (series is null) return NotFound();
        lock (plugin)
        {
            var config = plugin.Configuration;
            var approval = config.SeriesApprovals.Where(x => x.UserId == userId && x.SeriesId == seriesId)
                .OrderByDescending(x => x.ApprovedUtc).FirstOrDefault();
            Response.Headers.CacheControl = "no-store";
            return Ok(new SeriesApprovalState(seriesId, series.Name ?? "Unknown series",
                approval is not null, config.Enabled && config.AskToRememberSeriesApproval,
                approval is null ? null : DateTime.SpecifyKind(approval.ApprovedUtc, DateTimeKind.Utc)));
        }
    }

    /// <summary>List the signed-in user's approvals with accessible series names and dates.</summary>
    [HttpGet("Approval/Details")]
    public ActionResult<ApprovalDetails[]> ListApprovalDetails()
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);

        // Snapshot under the same lock as writes; resolve metadata outside that lock.
        (Guid SeriesId, DateTime ApprovedUtc)[] snapshot;
        lock (plugin)
            snapshot = plugin.Configuration.SeriesApprovals
                .Where(x => x.UserId == userId)
                .GroupBy(x => x.SeriesId)
                .Select(g => (g.Key, g.Max(x => x.ApprovedUtc))).ToArray();

        var details = snapshot.Select(entry =>
        {
            var series = libraryManager.GetItemById<Series>(entry.SeriesId, userId);
            return new ApprovalDetails(entry.SeriesId, series?.Name,
                DateTime.SpecifyKind(entry.ApprovedUtc, DateTimeKind.Utc), series is not null);
        }).OrderBy(x => !x.Available).ThenBy(x => x.SeriesName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(x => x.SeriesId).ToArray();

        Response.Headers.CacheControl = "no-store";
        return Ok(details);
    }

    /// <summary>Revoke every remembered series for this user only, in a single configuration update.</summary>
    [HttpDelete("Approval/All")]
    public ActionResult<BulkRevocationResponse> RevokeAllApprovals()
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        lock (plugin)
        {
            var config = plugin.Configuration.Copy();
            var count = config.SeriesApprovals.Where(x => x.UserId == userId)
                .Select(x => x.SeriesId).Distinct().Count();
            if (count > 0)
            {
                config.SeriesApprovals.RemoveAll(x => x.UserId == userId);
                plugin.UpdateConfiguration(config);
            }
            return Ok(new BulkRevocationResponse(count));
        }
    }

    /// <summary>Save or clear approval for an accessible series under this user.</summary>
    [HttpPost("Approval")]
    public ActionResult<ApprovalResponse> SaveApproval([FromBody] ApprovalRequest request)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        if (request.SeriesId == Guid.Empty) return BadRequest();
        if (request.Approved && libraryManager.GetItemById<Series>(request.SeriesId, userId) is null)
            return NotFound();
        lock (plugin)
        {
            var config = plugin.Configuration.Copy();
            if (request.Approved && (!config.Enabled || !config.AskToRememberSeriesApproval))
                return Conflict("Remembered approval is disabled.");
            config.SeriesApprovals.RemoveAll(x => x.UserId == userId && x.SeriesId == request.SeriesId);
            if (request.Approved)
                config.SeriesApprovals.Add(new SeriesApproval
                {
                    UserId = userId, SeriesId = request.SeriesId, ApprovedUtc = DateTime.UtcNow
                });
            plugin.UpdateConfiguration(config);
        }
        return Ok(new ApprovalResponse(request.Approved, request.SeriesId));
    }

    /// <summary>Revoke the current user's approval for a series.</summary>
    [HttpDelete("Approval")]
    public ActionResult<ApprovalResponse> RemoveApproval([FromQuery] Guid seriesId)
        => SaveApproval(new ApprovalRequest(seriesId, false));

    private bool TryGetUserId(out Guid id)
    {
        // Jellyfin 12.4's CustomAuthenticationHandler sets these specific claims.
        id = Guid.Empty;
        if (bool.TryParse(User.FindFirst("Jellyfin-IsApiKey")?.Value, out var apiKey) && apiKey)
            return false;
        return Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out id) && id != Guid.Empty;
    }

    private static IEnumerable<string> DetectReasons(BaseItem item, PluginConfiguration config, string scope)
    {
        if (!string.IsNullOrWhiteSpace(item.OfficialRating) &&
            (config.TriggerRatings ?? []).Any(x => Matches(x, item.OfficialRating)))
            yield return $"{scope} rating: {item.OfficialRating}";

        foreach (var tag in item.Tags ?? [])
            if ((config.TriggerTags ?? []).Any(x => Matches(x, tag)))
                yield return $"{scope} tag: {tag}";

        foreach (var keyword in config.TriggerNameKeywords ?? [])
            if (!string.IsNullOrWhiteSpace(keyword) &&
                (item.Name ?? string.Empty).Contains(keyword.Trim(), StringComparison.OrdinalIgnoreCase))
                yield return $"{scope} title keyword: {keyword.Trim()}";
    }

    private static bool Matches(string? rule, string? actual) =>
        !string.IsNullOrWhiteSpace(rule) && !string.IsNullOrWhiteSpace(actual) &&
        string.Equals(rule.Trim(), actual.Trim(), StringComparison.OrdinalIgnoreCase);
}
