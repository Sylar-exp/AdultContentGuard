using System.Globalization;
using Jellyfin.Plugin.AdultContentGuard.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.AdultContentGuard;

/// <summary>Main plugin entry point.</summary>
public sealed class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }

    public override string Name => "Adult Content Guard";

    public override string Description => "Confirm mature video playback and optionally remember approval per series.";

    public override Guid Id => Guid.Parse("a0a4f982-1d2d-4f47-8e21-bc0e55b2a190");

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
