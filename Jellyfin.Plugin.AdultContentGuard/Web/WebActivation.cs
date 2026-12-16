using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.AdultContentGuard.Web;

/// <summary>
/// Maintains only our marked script block and specific plugin config entry.
/// The server's configured web root is the only write target. Explicit admin opt-in.
/// </summary>
public sealed class WebActivation(IApplicationPaths paths, ILogger logger)
{
    public const string Key = "AdultContentGuardWebPlugin";
    private const string Begin = "<!-- AdultContentGuard:begin -->";
    private const string End = "<!-- AdultContentGuard:end -->";
    private const string ClientRoute = "../AdultContentGuard/ClientScript";
    private static readonly string Version = typeof(WebActivation).Assembly.GetName().Version!.ToString(3);
    private static readonly string Block = $"{Begin}\n<script src=\"{ClientRoute}?v={Version}\"></script>\n{End}";
    private static readonly Regex Marked = new(Regex.Escape(Begin) + ".*?" + Regex.Escape(End), RegexOptions.Singleline);
    // Accept only previous versions of our documented script tag, not extra custom content.
    private static readonly Regex Owned = new(@"^\s*<script\s+src=""(?:adult-content-guard\.js|\.\./AdultContentGuard/ClientScript)(?:\?v=[0-9.]+)?""></script>\s*$");
    private readonly object _gate = new();

    public ActivationStatus Status()
    {
        lock (_gate)
        {
            try
            {
                var snapshot = Read();
                return Describe(snapshot, "Web activation checked.");
            }
            catch (Exception e)
            {
                return new("unavailable", false, e.Message, null);
            }
        }
    }

    public ActivationStatus Apply(bool install)
    {
        lock (_gate)
        {
            try
            {
                var abi = typeof(MediaBrowser.Controller.IServerApplicationHost).Assembly.GetName().Version;
                if (install && (abi?.Major != 12 || abi.Minor != 4))
                    return new("error", false, "Automatic activation is supported only on Jellyfin Server 12.4. Verify Web compatibility before installing.", null);
                var old = Read();
                var html = old.Html;
                if (install)
                {
                    if (old.Marker is not null)
                        html = Marked.Replace(html, _ => Block, 1);
                    else
                    {
                        var head = Regex.Match(html, @"<head(?:\s[^>]*)?>", RegexOptions.IgnoreCase);
                        if (!head.Success) throw new InvalidOperationException("Web index.html has no head tag.");
                        html = html.Insert(head.Index + head.Length, "\n" + Block + "\n");
                    }
                    if (!HasKey(old.Plugins)) old.Plugins.Add(Key);
                    // Normalize duplicate entries left by a previous manual installation.
                    var found = false;
                    for (var i = 0; i < old.Plugins.Count;)
                    {
                        if (IsKey(old.Plugins[i]) && found) old.Plugins.RemoveAt(i);
                        else { if (IsKey(old.Plugins[i])) found = true; i++; }
                    }
                }
                else
                {
                    html = Marked.Replace(html, "");
                    for (var i = old.Plugins.Count - 1; i >= 0; i--)
                        if (IsKey(old.Plugins[i])) old.Plugins.RemoveAt(i);
                }
                // Preserve exact bytes / formatting if no semantic change.
                var config = old.Config.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n";
                var configChanged = !JsonNode.DeepEquals(old.Config, JsonNode.Parse(old.ConfigText));
                if (html == old.Html && !configChanged)
                    return Describe(Read(), install ? "Already active; no files changed." : "Already removed; no files changed.");

                // Back up both original files outside the web root before modifying either.
                var backupRoot = Path.GetFullPath(Path.Combine(paths.ProgramDataPath, "adult-content-guard-web-backups"));
                var relative = Path.GetRelativePath(old.Root, backupRoot);
                if (!Path.IsPathRooted(relative) && relative != ".." &&
                    !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal))
                    throw new InvalidOperationException("Backup folder must be outside the web root.");
                var backup = Path.Combine(backupRoot, DateTime.UtcNow.ToString("yyyyMMdd-HHmmssfff") + "-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(backup);
                File.WriteAllBytes(Path.Combine(backup, "index.html"), old.IndexBytes);
                File.WriteAllBytes(Path.Combine(backup, "config.json"), old.ConfigBytes);
                var indexWritten = false;
                var configWritten = false;
                try
                {
                    // Register only after the script exists; unregister before removing it.
                    if (!install && configChanged)
                    {
                        ReplaceFile(old.ConfigPath, Encode(config, old.ConfigBytes));
                        configWritten = true;
                    }
                    if (html != old.Html)
                    {
                        ReplaceFile(old.IndexPath, Encode(html, old.IndexBytes));
                        indexWritten = true;
                    }
                    if (install && configChanged)
                    {
                        ReplaceFile(old.ConfigPath, Encode(config, old.ConfigBytes));
                        configWritten = true;
                    }
                    var state = Describe(Read(), install ? "Web activation applied. Reload Jellyfin Web and reopen the iOS app."
                        : "Web activation removed. Reload clients.");
                    if (install ? !state.Active : state.Mode != "inactive")
                        throw new InvalidOperationException("Activation verification failed.");
                    logger.LogInformation("Adult Content Guard Web {Action}; backup: {Backup}", install ? "activated" : "removed", backup);
                    return state with { BackupPath = backup };
                }
                catch (Exception error)
                {
                    // Each replacement is atomic; restore any file changed by this operation.
                    try
                    {
                        if (indexWritten) ReplaceFile(old.IndexPath, old.IndexBytes);
                        if (configWritten) ReplaceFile(old.ConfigPath, old.ConfigBytes);
                    }
                    catch (Exception rollback)
                    {
                        logger.LogError(rollback, "Adult Content Guard rollback failed. Restore {Backup}", backup);
                        return new("error", false, $"Activation failed; automatic rollback incomplete. Restore the backup. {error.Message}", backup);
                    }
                    logger.LogError(error, "Adult Content Guard activation failed; originals restored");
                    return new("error", false, "No activation change retained: " + error.Message, backup);
                }
            }
            catch (Exception error)
            {
                logger.LogWarning(error, "Adult Content Guard cannot modify Jellyfin Web");
                return new("error", false, error.Message, null);
            }
        }
    }

    private static bool IsKey(JsonNode? entry) =>
        entry is JsonValue value && value.TryGetValue<string>(out var text) && text == Key;
    private static bool HasKey(JsonArray entries) => entries.Any(IsKey);

    private Snapshot Read()
    {
        if (string.IsNullOrWhiteSpace(paths.WebPath)) throw new InvalidOperationException("No configured Jellyfin Web directory.");
        var root = Path.GetFullPath(paths.WebPath);
        var index = Path.Combine(root, "index.html");
        var config = Path.Combine(root, "config.json");
        // Do not follow symlinked individual files or replace an unrelated custom script.
        foreach (var file in new[] { index, config })
        {
            if (!File.Exists(file)) throw new FileNotFoundException("Required Web file is missing.", file);
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidOperationException("Web files are symbolic links; use the manual installation tool.");
        }
        var indexBytes = File.ReadAllBytes(index);
        var configBytes = File.ReadAllBytes(config);
        var html = Decode(indexBytes);
        var configText = Decode(configBytes);
        var cfg = JsonNode.Parse(configText) as JsonObject;
        if (cfg?["plugins"] is not JsonArray plugins)
            throw new InvalidOperationException("config.json must contain an existing plugins array.");
        var match = Marked.Match(html);
        if (Regex.Matches(html, Regex.Escape(Begin)).Count != Regex.Matches(html, Regex.Escape(End)).Count ||
            Regex.Matches(html, Regex.Escape(Begin)).Count > 1 ||
            (html.Contains(Begin, StringComparison.Ordinal) && !match.Success))
            throw new InvalidOperationException("Malformed or duplicate activation markers; files left unchanged.");
        var marker = match.Success ? match.Value : null;
        if (marker is not null && !Owned.IsMatch(marker[Begin.Length..^End.Length]))
            throw new InvalidOperationException("Unexpected content inside the activation markers; files left unchanged.");
        var outside = Marked.Replace(html, "");
        if (outside.Contains("adult-content-guard.js", StringComparison.OrdinalIgnoreCase) ||
            outside.Contains(ClientRoute, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Unmarked Adult Content Guard inclusion found; remove it manually first.");
        return new(root, index, config, indexBytes, configBytes, html, configText, cfg, plugins, marker);
    }

    private static ActivationStatus Describe(Snapshot s, string message)
    {
        var keys = s.Plugins.Count(IsKey);
        if (s.Marker == Block && keys == 1) return new("managed", true, message, null);
        if (s.Marker is null && keys == 0) return new("inactive", false, message, null);
        if (s.Marker is not null && keys == 1)
        {
            // A manual static script needs to be updated as a separate step.
            var mode = s.Marker.Contains(ClientRoute, StringComparison.Ordinal) ? "outdated" : "manual";
            return new(mode, false, message, null);
        }
        return new("partial", false, message, null);
    }

    private static string Decode(byte[] bytes) => Encoding.UTF8.GetString(bytes).TrimStart('\uFEFF');
    private static byte[] Encode(string text, byte[] original)
    {
        var utf8 = new UTF8Encoding(original.AsSpan().StartsWith(Encoding.UTF8.GetPreamble()));
        return [..utf8.GetPreamble(), ..utf8.GetBytes(text)];
    }

    private static void ReplaceFile(string target, byte[] bytes)
    {
        var temp = Path.Combine(Path.GetDirectoryName(target)!, ".acg-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            File.WriteAllBytes(temp, bytes);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temp, File.GetUnixFileMode(target));
            File.Replace(temp, target, null);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    private sealed record Snapshot(string Root, string IndexPath, string ConfigPath, byte[] IndexBytes,
        byte[] ConfigBytes, string Html, string ConfigText, JsonObject Config, JsonArray Plugins, string? Marker);
}
