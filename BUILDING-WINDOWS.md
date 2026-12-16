# Windows build and use

Use the same Visual Studio installation that built the previous release.
Open Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj,
restore NuGet and build Release (net10.0, Jellyfin.Controller and Jellyfin.Model 12.4.0).

From Developer PowerShell in the source root:

    dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
    py -3 tools/package.py

Python 3.10+ is optional for packaging/activation; you can use the supplied compiled
binary ZIP and manual edits in README.md without Python.
Node.js is optional only for client development/testing.
See README.md for installation, activation, rollback, repository manifest and testing.
