using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.AdultContentGuard.Web;

/// <summary>Read-only runtime diagnostics; legacy cleanup is an explicitly invoked migration action.</summary>
public sealed class WebActivation(IApplicationPaths paths, ILogger logger)
{
    private readonly object _gate = new();
    private int _indexServed;
    private int _configServed;

    public void RecordServed(string kind)
    {
        if (kind == "index") Interlocked.Exchange(ref _indexServed, 1);
        else if (kind == "config") Interlocked.Exchange(ref _configServed, 1);
    }

    /// <summary>Validate both documents together before injecting either response.</summary>
    public bool CanTransform()
    {
        lock (_gate)
        {
            try { _ = Read(); return true; }
            catch (Exception ex)
            {
                // Not every request needs a warning in the log. Status exposes the actual reason.
                logger.LogDebug(ex, "Adult Content Guard Web preflight did not pass.");
                return false;
            }
        }
    }

    public ActivationStatus Status()
    {
        lock (_gate)
        {
            try { return Describe(Read()); }
            catch (Exception ex)
            {
                return new("unavailable", false, ex.Message, null, null, false, false);
            }
        }
    }

    private ActivationStatus Describe(Snapshot snapshot, string? message = null, string? backup = null)
    {
        var index = Volatile.Read(ref _indexServed) != 0;
        var config = Volatile.Read(ref _configServed) != 0;
        var registered = WebBootstrapMiddleware.Registered;
        var ready = registered && index && config;
        var mode = ready ? "runtime" : registered ? "ready" : "unavailable";
        message ??= ready ? "Current Web index and configuration have been served through the middleware. No Web writes needed."
            : registered ? "Middleware registered; reload Jellyfin Web to verify both transformed responses."
            : "Web middleware has not registered. Restart Jellyfin and check server logs.";
        if (snapshot.Legacy)
            message += " Legacy on-disk references remain. Perform the one-time cleanup before disabling/uninstalling.";
        return new(mode, ready, message, backup, snapshot.Legacy, index, config);
    }

    /// <summary>Remove only recognized legacy references. Never called on normal startup or playback.</summary>
    public ActivationStatus CleanupLegacy()
    {
        lock (_gate)
        {
            try
            {
                var old = Read();
                if (!old.Legacy) return Describe(old, "No legacy references found; no files changed.");
                foreach (var file in new[] { old.IndexPath, old.ConfigPath })
                    if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidOperationException("Web file is a symbolic link. Clean up manually.");

                var backupRoot = Path.GetFullPath(Path.Combine(paths.ProgramDataPath, "adult-content-guard-web-backups"));
                var relative = Path.GetRelativePath(old.Root, backupRoot);
                if (!Path.IsPathRooted(relative) && relative != ".." &&
                    !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal))
                    throw new InvalidOperationException("Backup folder must be outside the Web root.");
                var backup = Path.Combine(backupRoot, DateTime.UtcNow.ToString("yyyyMMdd-HHmmssfff") + "-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(backup);
                File.WriteAllBytes(Path.Combine(backup, "index.html"), old.IndexBytes);
                File.WriteAllBytes(Path.Combine(backup, "config.json"), old.ConfigBytes);
                var indexWritten = false;
                var configWritten = false;
                try
                {
                    // Unregister before removing the old static script reference.
                    if (old.CleanConfig != old.Config)
                    {
                        ReplaceFile(old.ConfigPath, WebResponseTransform.Encode(old.CleanConfig, old.ConfigBytes));
                        configWritten = true;
                    }
                    if (old.CleanHtml != old.Html)
                    {
                        ReplaceFile(old.IndexPath, WebResponseTransform.Encode(old.CleanHtml, old.IndexBytes));
                        indexWritten = true;
                    }
                    var cleaned = Read();
                    if (cleaned.Legacy) throw new InvalidOperationException("Legacy cleanup verification failed.");
                    logger.LogInformation("Adult Content Guard removed legacy Web references; backup: {Backup}", backup);
                    return Describe(cleaned, "Legacy references removed. Middleware remains enabled; no elevated permissions needed again.", backup);
                }
                catch (Exception error)
                {
                    try
                    {
                        if (indexWritten) ReplaceFile(old.IndexPath, old.IndexBytes);
                        if (configWritten) ReplaceFile(old.ConfigPath, old.ConfigBytes);
                    }
                    catch (Exception rollback)
                    {
                        logger.LogError(rollback, "Adult Content Guard legacy cleanup rollback failed. Restore {Backup}", backup);
                        return new("error", false, "Legacy cleanup failed and rollback was incomplete. Restore the backup. " +
                            error.Message, backup, true, false, false);
                    }
                    logger.LogWarning(error, "Adult Content Guard legacy cleanup failed; original Web files retained");
                    return new("error", false, "Legacy cleanup failed; originals retained. Windows: temporarily run Jellyfin as administrator, then retry. " +
                        error.Message, backup, true, false, false);
                }
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Adult Content Guard could not perform explicit legacy cleanup");
                return new("error", false, ex.Message, null, null, false, false);
            }
        }
    }

    private Snapshot Read()
    {
        if (string.IsNullOrWhiteSpace(paths.WebPath)) throw new InvalidOperationException("No configured Jellyfin Web directory.");
        var root = Path.GetFullPath(paths.WebPath);
        var index = Path.Combine(root, "index.html");
        var config = Path.Combine(root, "config.json");
        // Limit memory usage; a normal Jellyfin bootstrap is tiny.
        static byte[] ReadSmall(string file)
        {
            var info = new FileInfo(file);
            if (info.Length > WebResponseTransform.MaxBytes) throw new InvalidDataException("Web bootstrap too large.");
            return File.ReadAllBytes(file);
        }
        var indexBytes = ReadSmall(index);
        var configBytes = ReadSmall(config);
        var html = WebResponseTransform.Decode(indexBytes);
        var json = WebResponseTransform.Decode(configBytes);
        var cleanHtml = WebResponseTransform.Html(html, false);
        var cleanConfig = WebResponseTransform.Config(json, false);
        return new(root, index, config, indexBytes, configBytes, html, json, cleanHtml, cleanConfig);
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
        byte[] ConfigBytes, string Html, string Config, string CleanHtml, string CleanConfig)
    {
        public bool Legacy => CleanHtml != Html || CleanConfig != Config;
    }
}
