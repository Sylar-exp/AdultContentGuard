# Windows build and use — v1.5.0.0

Use the same Visual Studio installation that built the previous release.
Open Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj,
restore NuGet and build Release (net10.0, Jellyfin.Controller and Jellyfin.Model 12.4.0).

From Developer PowerShell in the source root:

    dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
    py -3 tools/package.py

Python 3.10+ is optional for packaging and the fallback manual activation tool.
Install the provided binary ZIP and use Dashboard → Adult Content Guard →
Activate / repair Web to use the embedded script without Python.
The server service account needs write access to its configured Web files.
The dashboard startup-repair checkbox is opt-in.
Node.js is optional only for client development/testing.
See README.md for installation, activation, rollback, repository manifest and testing.
