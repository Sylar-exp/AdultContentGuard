# Jellyfin Adult Content Guard — 1.6.1.0

A playback confirmation plugin for **Jellyfin Server and Web 12.4 / .NET 10**.
Chrome and the official Jellyfin iOS Web-wrapper app were user-confirmed on
v1.6.0.0. This maintenance release changes the Web loading mechanism, not the
playback or approval experience.

## IMPORTANT: upgrading from v1.6.0.0 or earlier

**If you previously used the old Web activation, you must perform a one-time
legacy cleanup. On Windows, run Jellyfin temporarily as administrator for this
cleanup when updating.** Do not permanently run the server elevated or weaken
permissions on Program Files.

1. Keep the existing plugin configuration XML and saved approvals.
2. Install/update to 1.6.1.0 and restart Jellyfin.
3. Open Dashboard → Adult Content Guard. If legacy references are detected,
   the dashboard displays the one-time migration notice.
4. On Windows, fully exit the Jellyfin tray/server process, temporarily start
   Jellyfin as administrator with the **same account and data directory**, and
   return to the plugin dashboard. If running as a service, use an authorized
   administrator to perform the one-time cleanup, not a permanent service
   account change.
5. Click **Clean up legacy Web files** and confirm. It backs up the original
   index.html and config.json outside the Web root before removing only the
   recognized old references and duplicate entries. It leaves other plugins,
   user data and approvals intact. An old unreferenced static JS file may remain
   harmlessly on disk.
6. Exit the elevated instance; start Jellyfin normally. Hard-refresh the browser
   and reopen the iOS app. Verify that the status says **Active — request-time
   middleware**, no legacy references remain, and the browser console returns
   `AdultContentGuard.version === "1.6.1"`.
   
To be safe; ensure you are never running as admin to install or update any plugins, follow in simple:
1. Install v1.6.1.0 while running Jellyfin normally.
2. Restart Jellyfin.
3. Temporarily launch Jellyfin as administrator only to perform legacy Web cleanup.
4. Exit and restart Jellyfin normally.

If you already removed the old Web activation before updating, or never used
it, no administrator elevation or cleanup is needed. The new middleware
normalizes recognized legacy references in *served responses* even when the
Web files are read-only, so playback can work before cleanup. However, clean up
the original references on disk before disabling/uninstalling the plugin;
otherwise Jellyfin could still try to load the old plugin script after removal.
If cleanup is denied, do not repeatedly try or grant broad permissions; the
read-only middleware continues to work. If you cannot clean up while Jellyfin
runs, stop it and have an authorized administrator remove the known legacy
references or restore appropriate backups. On read-only Docker mounts, do
the one-time cleanup in the persistent host files/custom image as appropriate.

## What it does

- Uses Jellyfin Web's native preplay interceptor, checks item and parent series
  metadata, and shows an optional confirmation before flagged playback.
- Yes plays. No cancels. Check **Save approval for this series** to skip warnings
  for that series, or **Skip all future adult-content warnings for my account**
  to opt out account-wide for movies and shows. Neither checkbox is selected by
  default; choices are mutually exclusive; No never saves.
- Personal Settings → Content approvals lists saved series, allows individual
  and bulk revoke, and includes **Show adult-content warnings for my account**.
  All changes are per authenticated user and server-persisted. Re-enabling the
  guard retains individual series approvals; revoke separately if desired.
- Series More menu → Content approval supports save and revoke without playback.
- Dashboard → Adult Content Guard manages detection rules, warning text, master
  enable, and administrator policy for per-series and account-wide opt-outs.
- Automatically loads the embedded Web client via HTTP middleware, without
  modifying the Web installation, third-party plugins or browser extensions.
  Saved configuration and per-user approvals are still written to Jellyfin's
  normal writable plugin configuration directory.

**Advisory reminder, not parental-control enforcement.** The existing fail-open
behavior permits playback if checks cannot be completed. Unsupported native
clients, remote playback and separate Web hosts may bypass the guard. Use
Jellyfin parental controls for enforcement.

## Installing and upgrading

### Jellyfin plugin catalog

Add the existing repository's direct manifest URL:
https://raw.githubusercontent.com/Sylar-exp/AdultContentGuard/main/manifest.json

Find Adult Content Guard in the catalog and select the compatible 1.6.1.0
release once published. Install and restart. After updating from an activated
older version, follow the one-time migration steps above. No separate activation
step on clean installations, no write permission to Web files, no Python needed.
If the plugin doesn't update automatically, use Dashboard → Scheduled Tasks →
Update Plugins or manually select the new version in the plugin catalog.
Plugin auto-update defaults off in the package's local metadata.

### Manual binary installation

1. Stop Jellyfin and back up the plugin and configuration.
2. Move old Adult Content Guard plugin folders outside the scanned plugins
   directory. Keep `plugins/configurations/Jellyfin.Plugin.AdultContentGuard.xml`.
3. In the active plugins directory create `AdultContentGuard_1.6.1.0` and
   extract the compiled release ZIP directly into it (DLL and meta.json).
   Do not extract the source archive or ship Jellyfin-owned runtime assemblies.
4. Start Jellyfin; confirm version 1.6.1.0 is Active. Complete legacy migration
   if required; hard-refresh browsers and force-close/reopen the iOS app.

## Server-side Web integration

The plugin registers an ASP.NET Core IStartupFilter through Jellyfin's
IPluginServiceRegistrator. It wraps only the server's normal Web index and
config routes under the configured base URL, leaving Jellyfin's own
routing, redirects and static-file handlers in place. Both on-disk bootstrap
documents are validated before any transformation.

- The HTML response receives one synchronous reference to the embedded,
  versioned `../AdultContentGuard/ClientScript?v=1.6.1` before Web app scripts.
- The JSON response contains exactly one AdultContentGuardWebPlugin entry.
  Unrelated plugins, HTML and JSON settings are preserved; known previous
  script tags and duplicate registrations are normalized in memory.
- Only successful HTML/JSON representations are transformed. The middleware
  requests complete identity representations internally, removes stale static
  validators and range metadata from the transformed response, recalculates
  Content-Length and sets no-store. HEAD reports the transformed length
  without a body. Other assets/requests use the ordinary Jellyfin pipeline.
  A reverse proxy may compress the outgoing response normally; do not cache
  the transformed bootstrap or the script endpoint.
- A malformed/unknown legacy reference or invalid Web configuration is not
  silently overwritten. The middleware fails open and the dashboard reports
  the preflight issue. Check the actual served Web UI after upgrading Jellyfin.
- A separately hosted Web client is not served by this middleware. Native
  apps that do not load the server's Web UI still require their own integration.

### Administrative status and migration safety

Dashboard → Adult Content Guard now shows the integration status rather than
activation/repair controls. “Middleware ready” means the pipeline registered;
“Active — request-time middleware” means both transformed responses have been
served. This is server-side evidence, not proof that every client has refreshed.
The refresh button never edits Web files.

The old MaintainWebActivation XML field is read for compatibility only and
ignored; saving dashboard settings resets it to false. Cached legacy dashboard
activation endpoints no longer edit files. The cleanup action is administrator
only and requires an explicit confirmation; normal startup never calls it.
Cleanup uses same-directory atomic replacements with rollback and backed-up
original files under the server data directory's
`adult-content-guard-web-backups`. A failure creating a temporary file does
not silently claim success. A crash between separate file replacements may
require restoring the backups. Unknown content, malformed markers and
symlinked files require manual inspection. Cleanup does not delete the old
static JS file itself.

### Disabling or uninstalling

For clean installs, simply disable/uninstall and restart Jellyfin; the middleware
will no longer run. If legacy references remain from older versions, clean up
first using the dashboard while the plugin is still enabled. Reload clients after
restart. Keep the configuration XML if you may reinstall. Do not delete the
plugin while its old disk references still exist.

To roll back to v1.6.0.0, preserve the XML, stop Jellyfin, remove the new plugin
folder from the scanned path, restore the old binary and use that version's
documented activation mechanism. That older mechanism modifies Web files and
may require permissions. Keep a backup of the current Web files and settings;
do not run the current legacy tool for normal 1.6.1 deployment.

## Administrator settings

- Enable adult content confirmation (global switch).
- Allow users to save approval for a series.
- Allow users to turn off all warnings for their account (default on).
  Turning off either approval policy suspends the corresponding saved choices
  without deleting them. Users can still clear saved opt-outs.
- Content ratings and metadata tags: exact case-insensitive matches. Defaults
  NC-17, TV-MA, XXX; tags adult, explicit, 18+, pornographic. TV-MA is not
  specific to sexual content. Titles match case-insensitive substrings.
- Warning message: plain text, 1–1000 characters; up to 100 nonempty lines per
  list, each up to 128 characters. Empty arrays disable that rule.
- Dedicated admin-only API updates merge into the latest configuration under
  the same lock used for approval changes. Personal records are never returned
  to the dashboard. Per-user API derives the account from authenticated user
  claims, not a supplied user ID.

## Build from source

Use Visual Studio with the .NET 10 SDK and NuGet packages Jellyfin.Controller
and Jellyfin.Model 12.4.0. Open the csproj and Release build:

```powershell
dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
py -3 tools/package.py
```

Output: dist/AdultContentGuard-1.6.1.0.zip. Python 3.10+ is only needed for the
development packaging tool, not installation. Node is only needed for testing.

Run regressions:

```sh
npm install --no-save --no-package-lock jsdom@31.3.0
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -v
dotnet run --project tests/WebTransform.Tests/WebTransform.Tests.csproj -c Release
```

The legacy Python activation tool is retained for historical compatibility and
testing of rollback/cleanup workflows, **not a requirement or recommended
installation method for 1.6.1**.

## GitHub release workflow

For the maintainer of Sylar-exp/AdultContentGuard, apply the provided Git patch
to the latest main or copy the changed sources. Keep the live manifest and prior
release history. The patch includes a small workflow update to run the new C#
transformation tests and use the package changelog as the GitHub Release notes
so the migration warning is visible in both GitHub and Jellyfin.

Commit and push the code, tag v1.6.1.0 and push the tag. The existing workflow
builds the ZIP, validates it, publishes the release, computes the actual ZIP
MD5 and updates the manifest while retaining old versions. Do not upload a
different ZIP under an already published version.

For manual hosting, build once and generate a manifest using the exact archive:

```powershell
py -3 tools/package.py --existing-zip "dist/AdultContentGuard-1.6.1.0.zip" --source-url "https://YOUR-HOST/releases/AdultContentGuard-1.6.1.0.zip" --manifest-history "manifest.json" --owner "YOUR-NAME"
```

Use the real hosted URL; upload the exact ZIP and resulting manifest. If Jellyfin
reports an error getting details from the repository, check the manifest URL,
server connectivity and version compatibility. The plugin's independent
Dashboard entry can still be used for configuration.

## Manual acceptance checklist

1. Fresh server install with a read-only Web root: restart and reload the UI.
   No permission changes, manual activation or script copy should be necessary.
2. On an older activated server, verify the dashboard migration notice and
   perform one-time cleanup with appropriate permissions. Restart normally.
3. Confirm current client version with `AdultContentGuard.version`.
4. Test a flagged episode: No cancels; Yes with neither checkbox prompts
   next time; series approval and individual revoke behave as before.
5. Test account-wide opt-out and restore under Settings → Content approvals;
   verify another account is unaffected and stored series approvals persist.
6. Check the admin detection rules and policies; test Chrome and physical iOS
   including resume and auto-next. Other native/remote clients remain unverified.
7. Check the server's configured base URL or reverse proxy, if used.
8. After removing legacy references, disable/uninstall and restart; ensure Web
   is unaffected. Keep backups for recovery.

See CHANGELOG.md and TEST-RESULTS.md for the release details.
