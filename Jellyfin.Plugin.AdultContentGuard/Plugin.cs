using System.Globalization;
using Jellyfin.Plugin.AdultContentGuard.Configuration;
using Jellyfin.Plugin.AdultContentGuard.Web;
using Microsoft.Extensions.Logging;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.AdultContentGuard;

/// <summary>Main plugin entry point.</summary>
public sealed class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer, ILogger<Plugin> logger)
        : base(applicationPaths, xmlSerializer)
    {
        Activation = new WebActivation(applicationPaths, logger);
        Instance = this;
        if (Configuration.MaintainWebActivation)
            Activation.Apply(true);
    }

    public WebActivation Activation { get; }

    public static Plugin? Instance { get; private set; }

    public override string Name => "Adult Content Guard";

    public override string Description => "Confirm mature video playback and optionally remember approval per series.";

    public override Guid Id => Guid.Parse("a0a4f982-1d2d-4f47-8e21-bc0e55b2a190");

    // Persist first; do not expose a failed update as an in-memory success.
    public override void UpdateConfiguration(BasePluginConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        lock (this)
        {
            var next = (PluginConfiguration)configuration;
            SaveConfiguration(next);
            Configuration = next;
            ConfigurationChanged?.Invoke(this, configuration);
        }
    }

    public override void SaveConfiguration(PluginConfiguration config)
    {
        lock (this)
        {
            var target = ConfigurationFilePath;
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            var temp = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                XmlSerializer.SerializeToFile(config, temp);
                if (File.Exists(target))
                {
                    if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temp, File.GetUnixFileMode(target));
                    File.Replace(temp, target, null);
                }
                else
                {
                    if (!OperatingSystem.IsWindows())
                        File.SetUnixFileMode(temp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                    File.Move(temp, target);
                }
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }

    public IEnumerable<PluginPageInfo> GetPages() =>
    [
        new PluginPageInfo
        {
            Name = "AdultContentGuard",
            DisplayName = Name,
            EnableInMainMenu = true,
            MenuIcon = "shield",
            EmbeddedResourcePath = string.Format(
                CultureInfo.InvariantCulture,
                "{0}.Configuration.configPage.html",
                GetType().Namespace)
        }
    ];
}
