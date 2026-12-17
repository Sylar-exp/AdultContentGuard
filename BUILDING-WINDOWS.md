# Windows build and use — v1.6.1.0

Use Visual Studio with the .NET 10 SDK. Open the plugin csproj, restore NuGet
(Jellyfin.Controller and Jellyfin.Model 12.4.0), and build Release.

```powershell
dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
py -3 tools/package.py
```

Install the generated binary ZIP and restart Jellyfin. Web integration now loads
automatically through HTTP middleware. No Python, write permission to Program
Files, or permanent administrator privileges are needed for normal use.

**Older activated installations:** temporarily run Jellyfin as administrator
for one-time cleanup under Dashboard → Adult Content Guard → Clean up legacy
Web files. Restart normally afterward. Clean installations need no elevation.
See README.md and CHANGELOG.md for the exact migration procedure.
