using Jellyfin.Plugin.AdultContentGuard.Api;
using Jellyfin.Plugin.AdultContentGuard.Web;
using Microsoft.AspNetCore.Hosting;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.Extensions.DependencyInjection;

namespace Jellyfin.Plugin.AdultContentGuard;

/// <summary>Registers the plugin's API controller with Jellyfin's service container.</summary>
public sealed class PluginServiceRegistrator : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.AddScoped<ContentGuardController>();
        serviceCollection.AddScoped<AdminController>();
        serviceCollection.AddTransient<IStartupFilter, WebBootstrapStartupFilter>();
    }
}
