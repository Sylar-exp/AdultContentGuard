using System.Text.Json.Serialization;
using Jellyfin.Plugin.AdultContentGuard.Configuration;
using Jellyfin.Plugin.AdultContentGuard.Web;
using MediaBrowser.Common.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.AdultContentGuard.Api;

/// <summary>Admin-only settings and explicit server-local Web activation. No approval records are exposed.</summary>
[ApiController]
[Authorize(Policy = Policies.RequiresElevation)]
[Route("AdultContentGuard/Admin")]
public sealed class AdminController : ControllerBase
{
    private bool IsUser => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) &&
        id != Guid.Empty && !(bool.TryParse(User.FindFirst("Jellyfin-IsApiKey")?.Value, out var key) && key);

    [HttpGet("Settings")]
    public ActionResult<AdminSettings> GetSettings()
    {
        if (!IsUser) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        Response.Headers.CacheControl = "no-store";
        lock (plugin) return Ok(AdminSettings.From(plugin.Configuration));
    }

    [HttpPut("Settings")]
    public ActionResult<AdminSettings> SetSettings([FromBody] AdminSettings request)
    {
        if (!IsUser) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        if (request.Enabled is null || request.AskToRememberSeriesApproval is null ||
            request.MaintainWebActivation is null || string.IsNullOrWhiteSpace(request.WarningText) ||
            request.WarningText.Length > 1000 || !ValidRules(request.TriggerRatings) ||
            !ValidRules(request.TriggerTags) || !ValidRules(request.TriggerNameKeywords))
            return BadRequest("Settings require all fields, a warning of 1–1000 characters, and up to 100 nonempty single-line entries per rule list (max 128 characters each).");

        lock (plugin)
        {
            // Merge into the CURRENT config under the approval lock; never replace
            // approvals with stale data from an administrator's browser.
            var config = plugin.Configuration.Copy();
            config.Enabled = request.Enabled.Value;
            config.AskToRememberSeriesApproval = request.AskToRememberSeriesApproval.Value;
            // A cached v1.5 dashboard doesn't send this field; preserve the current policy.
            config.AllowUserOptOut = request.AllowUserOptOut ?? config.AllowUserOptOut;
            config.MaintainWebActivation = request.MaintainWebActivation.Value;
            config.TriggerRatings = Normalize(request.TriggerRatings!);
            config.TriggerTags = Normalize(request.TriggerTags!);
            config.TriggerNameKeywords = Normalize(request.TriggerNameKeywords!);
            config.WarningText = request.WarningText.Trim();
            plugin.UpdateConfiguration(config);
            return Ok(AdminSettings.From(config));
        }
    }

    [HttpGet("Web")]
    public ActionResult<ActivationStatus> GetWebStatus()
    {
        if (!IsUser) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        Response.Headers.CacheControl = "no-store";
        return Ok(plugin.Activation.Status());
    }

    [HttpPost("Web/Activate")]
    public ActionResult<ActivationStatus> ActivateWeb()
    {
        if (!IsUser) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        lock (plugin)
        {
            var result = plugin.Activation.Apply(true);
            return result.Active ? Ok(result) : Conflict(result);
        }
    }

    [HttpPost("Web/Remove")]
    public ActionResult<ActivationStatus> RemoveWeb()
    {
        if (!IsUser) return Unauthorized();
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503);
        lock (plugin)
        {
            // Disable startup repair before removing the patch (even if Web is read-only).
            var config = plugin.Configuration.Copy();
            if (config.MaintainWebActivation)
            {
                config.MaintainWebActivation = false;
                plugin.UpdateConfiguration(config);
            }
            var result = plugin.Activation.Apply(false);
            return result.Mode == "inactive" ? Ok(result) : Conflict(result);
        }
    }

    private static bool ValidRules(string[]? rules) => rules is { Length: <= 100 } &&
        rules.All(s => !string.IsNullOrWhiteSpace(s) && s.Trim().Length <= 128 &&
            !s.Any(char.IsControl));
    private static string[] Normalize(string[] rules) =>
        rules.Select(s => s.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
}

// Nullable fields intentionally distinguish omitted fields from false/empty.
public sealed record AdminSettings(
    [property: JsonPropertyName("enabled")] bool? Enabled,
    [property: JsonPropertyName("askToRememberSeriesApproval")] bool? AskToRememberSeriesApproval,
    [property: JsonPropertyName("triggerRatings")] string[]? TriggerRatings,
    [property: JsonPropertyName("triggerTags")] string[]? TriggerTags,
    [property: JsonPropertyName("triggerNameKeywords")] string[]? TriggerNameKeywords,
    [property: JsonPropertyName("warningText")] string? WarningText,
    [property: JsonPropertyName("maintainWebActivation")] bool? MaintainWebActivation,
    [property: JsonPropertyName("allowUserOptOut")] bool? AllowUserOptOut)
{
    public static AdminSettings From(PluginConfiguration c) => new(c.Enabled, c.AskToRememberSeriesApproval,
        c.TriggerRatings ?? [], c.TriggerTags ?? [], c.TriggerNameKeywords ?? [], c.WarningText, c.MaintainWebActivation, c.AllowUserOptOut);
}
