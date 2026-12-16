# Jellyfin Adult Content Guard — 1.5.0.0

Cumulative release of roadmap items 1.3–1.5, targeting **Jellyfin Server 12.4,
Jellyfin Web 12.4 and .NET 10**. Continues the prior project with the same
plugin GUID `a0a4f982-1d2d-4f47-8e21-bc0e55b2a190` and the same configuration XML
and per-user series approval records. New optional configuration fields default safely.

## What it does

- Checks metadata for each local video play attempt through Jellyfin Web's
  native PreplayIntercept hook, including parent series metadata for episodes.
- Shows a Yes/No warning and optional unchecked “Save approval for this series”
  checkbox. No cancels playback. Yes approves the attempt; checked saves a
  series-wide approval for this account. Movies have no series checkbox.
- Personal Settings → Content approvals: list named/date-stamped approvals,
  revoke individually or revoke all with confirmation.
- **Series More (three-dot) menu → Content approval:** view current state for
  the selected series, explicitly save or revoke approval without playing an episode.
- **Dashboard → Adult Content Guard:** change detection ratings, tags, title
  keywords, warning message, whether the guard is enabled and whether remembered
  approvals are permitted. Save changes without replacing anybody's approvals.
- **Dashboard Web integration:** activate/repair or remove the Web bootstrap.
  Optionally maintain it automatically on server startup. Uses the plugin's
  embedded JavaScript, not a separate injection or Chrome extension.
- Package tool supports merging releases into an existing catalog manifest.

A saved approval applies to the entire series, including subsequent flagged
episodes. This is an **advisory reminder, not parental-control enforcement**.
If the check fails, the established fail-open behavior allows playback;
unsupported native/remote clients may bypass it. Admins can use Jellyfin's built-in
parental controls separately for enforcement.

## Upgrade / install the compiled binary

1. Stop Jellyfin. Back up the old plugin, Web files and the configuration XML.
2. Move the old Adult Content Guard version's folder **outside** the plugins
   directory so only one version is scanned. Keep the existing
   `plugins/configurations/Jellyfin.Plugin.AdultContentGuard.xml`.
3. Create `AdultContentGuard_1.5.0.0` in the active Jellyfin plugins directory.
   Extract the binary release ZIP there, with the compiled DLL and meta.json
   directly inside. Do not copy server-owned DLLs or extract the source archive
   into plugins.
4. Start Jellyfin. Confirm the plugin is Active, version 1.5.0.0.
5. In the Dashboard's Plugins sidebar, select **Adult Content Guard**.
6. Click **Activate / repair Web**. The status should become “Active — embedded
   script”. Existing marked static activation from 1.1/1.2 migrates to a managed
   relative `../AdultContentGuard/ClientScript?v=1.5.0` URL. No separate JavaScript
   install, Python or Chrome extension is necessary on a writable Web installation.
7. Optionally check **Apply or repair Web activation on server startup** and
   click **Save settings**. This defaults OFF; only enable it after checking the
   result of manual dashboard activation. On startup the server checks and repairs
   its own Web files, but does not automatically enable this option on new installs.
8. Hard-refresh browsers. Force-close/reopen the official Jellyfin iOS app.
   If it still caches earlier Web content, disconnect/reconnect the server or
   clear the client's site data as appropriate. Verify in desktop console:
   `AdultContentGuard.version` should return `"1.5.0"`.

The official iOS app uses the shared server-hosted Web interface; the prior
1.1 playback flow was user-confirmed on iOS. The new interfaces need physical
device testing. No proprietary client modification or public repository is required.

## Managing approvals

Open a series' detail page and press its **More (⋮)** button. Select
**Content approval**. The dialog fetches the actual accessible series and its
saved state from the server. **Save approval** explicitly approves the entire
series for the signed-in account; **Revoke approval** clears it. If remembering
is disabled, an existing saved approval can still be revoked. This option is
also attached to supported Series card menus. Non-series items and other-server
cards are not bound; future Jellyfin Web markup changes may require updating
the narrowly scoped menu selectors.

Personal **Settings → Content approvals** remains available below Playback.
It is the place to revoke inaccessible/deleted series and clear all your
approvals. No developer console or administration privileges are necessary.

## Administrator settings

Dashboard → Adult Content Guard:

- **Enable adult content confirmation** toggles metadata prompting.
- **Allow users to save approval for a series** controls remembering/reusing
  approvals. Turning it off does not delete approvals; turning it back on
  restores their effect.
- **Content ratings** and **metadata tags**: exact, case-insensitive rules.
- **Title keywords**: case-insensitive substring rules.
- **Confirmation message**: plain text, up to 1000 characters.
- Each rule list accepts up to 100 nonempty lines (128 trimmed characters each).
  Empty lists disable that rule type. Case-insensitive duplicates are removed.
- Defaults: NC-17, TV-MA, XXX; tags adult, explicit, 18+, pornographic;
  no title keywords. TV-MA can mean violence or language, not just sexual content.
- **Save settings** applies to subsequent playback checks without restarting.
  Dashboard edits use dedicated admin-only endpoints and merge into the current
  XML configuration under the same lock as approval writes. No personal approval
  records are sent to or overwritten by the editor.
- Approval writes persist via a same-directory temporary XML followed by
  replacement; failed disk writes do not publish a new in-memory configuration.

### Managed Web activation

The plugin derives the Web directory from Jellyfin's own IApplicationPaths.WebPath.
It only edits the marked Adult Content Guard script block and its named entry
in the existing config.json plugins array. It does not replace the Web bundle.
It creates timestamped backups under the active server data directory
`adult-content-guard-web-backups` (outside the Web root). It refuses unknown
content inside markers, unmarked duplicate inclusions, unexpected config structure
and symlinked individual Web files. Each replacement is atomic; if one fails the
plugin attempts to restore any file it already changed and reports the backup.
The backup is kept even if activation fails. A sudden process or OS crash between
the two file replacements can still require manual restoration or repair.

The API checks Server 12.4 ABI before applying the patch. Independently verify
the actual Web build is still compatible if you use a custom Web installation.
Automatic repair is opt-in, is limited to one attempt at startup, and does not
grant permissions or change ownership of directories. On read-only Docker layers,
protected Windows installation directories, or other unwritable Web roots, use
the fallback below. Do not make the whole Jellyfin directory world-writable.
Apply Web updates when no clients are playing; the two files are not one
transaction. Old static script files may remain on disk after migration but are
not referenced by the managed bootstrap.

**Before disabling or uninstalling:** select **Remove Web activation** in the
dashboard. This also disables startup repair, removes only the marked block and
named config entry, and leaves saved approvals alone. Reload clients, then stop
Jellyfin and remove the plugin folder. If the Web UI is unavailable, use the
fallback removal tool or restore the backup files while the server is stopped.
Do not leave a Web plugin factory registered if its server DLL is removed.

### Fallback: manual Python tool

The prior reversible tool remains available for installations where the server
user cannot edit Web files. Stop Jellyfin, then use appropriate administrator
permissions on the server. Locate the directory with both index.html and config.json:

- Windows often `C:\Program Files\Jellyfin\Server\jellyfin-web`
- Linux often `/usr/share/jellyfin/web`
- Official Docker image often `/jellyfin/jellyfin-web` inside the container;
  use a persistent writable mount or a custom image if necessary.

Windows PowerShell, from this source root:

```powershell
py -3 tools\activate_web.py install "C:\Program Files\Jellyfin\Server\jellyfin-web"
```

Linux:

```sh
sudo python3 tools/activate_web.py install /usr/share/jellyfin/web
```

This older method copies a static JS file and uses the marked static script
inclusion with a version cache-buster. It intentionally needs re-running on
future upgrades. Backups default outside the Web root. Dashboard status may say
“Manual/static activation detected” rather than "Active — embedded script";
that is not by itself an error. The server endpoint and version check diagnose
whether the current script is loaded. To remove either the manual or managed
block with the tool:

```powershell
py -3 tools\activate_web.py remove "C:\Program Files\Jellyfin\Server\jellyfin-web"
```

Disable startup repair in the dashboard first; if unavailable, stop the server,
back up the configuration XML and set MaintainWebActivation to false. Start the
server after applying the fallback changes.

If no Python is available, back up Web files and copy the included
web/adult-content-guard.js into the Web root. Insert immediately after the head
opening tag (before app scripts), replacing any previous marked block:

```html
<!-- AdultContentGuard:begin -->
<script src="adult-content-guard.js?v=1.5.0"></script>
<!-- AdultContentGuard:end -->
```

Ensure the existing config.json plugins array includes "AdultContentGuardWebPlugin"
exactly once. Preserve other entries.

### Roll back to 1.2

Remove managed activation first (or remove its markers with the fallback).
Stop Jellyfin. Move 1.5 outside the scanned plugin directory, restore the
1.2 binary folder, and rerun the original 1.2 source activation script.
Keep the configuration XML if you want to preserve approvals; 1.2 ignores the
new maintenance field. Retain backups. Restart and reload clients.

## Repository packaging and the repository-details error

The binary ZIP contains only the plugin assembly and valid local meta.json.
Jellyfin can load it locally, but manual installation alone does not create
a catalog entry. If the plugin-details page reports "An error occurred while
getting the plugin details from the repository", use the independent Dashboard
sidebar entry for settings. To supply catalog metadata, you need a reachable
HTTP(S) host for the final ZIP and a matching manifest. If other plugins show the
same error too, check repository connectivity and server logs.

Use your own GitHub Releases, Git server or private web host. **No host/repository
has been created or published for you.** Once you know the final download URL,
generate a manifest for the existing binary ZIP (the exact bytes matter):

```powershell
py -3 tools/package.py --existing-zip "C:/path/to/AdultContentGuard-1.5.0.0.zip" --source-url "https://YOUR-HOST/releases/AdultContentGuard-1.5.0.0.zip" --owner "YOUR-NAME"
```

Replace the examples with actual paths and a reachable URL. To merge into
an existing catalog rather than starting over, add:
`--manifest-history "C:/path/to/manifest.json"`.
The tool also automatically merges an existing dist/manifest.json. It keeps
other plugins, retains previous versions, sorts this plugin's versions newest
first, checks the target ABI, and computes the required MD5 of the actual ZIP.
It refuses conflicting same-version URLs or checksums unless explicitly passed
`--replace-version` (prefer new versions instead). Use --existing-zip for an archive
that has already been published; do not recreate a released ZIP with the same version.
The manifest changes atomically and is not published automatically.

Upload that ZIP unchanged and the generated `dist/manifest.json` to your host.
Then Dashboard → Plugins → Repositories, add your DIRECT manifest.json URL.
After refreshing the catalog, look for Adult Content Guard and its version.
A catalog installation still requires the one-time dashboard Web activation
unless previously enabled startup repair applies the patch. Plugin auto-update
defaults off in local meta.json; Web repair is a distinct setting.

Official repository guidance: https://jellyfin.org/docs/general/server/plugins/

## Source and build

Visual Studio with the same .NET 10 SDK and C# setup used for 1.1 / 1.2 works.
Open Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj,
NuGet restore and Release build.

```powershell
dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
py -3 tools/package.py
```

The output is dist/AdultContentGuard-1.5.0.0.zip. Python 3.10+ is optional for
packaging and the fallback activation tool; not required to compile or to use
dashboard activation. Node is only for tests. Jellyfin server owns its runtime
DLLs; the package excludes them.

Source organization:
- Api/ContentGuardController.cs: user-authenticated check and approval APIs.
- Api/AdminController.cs: elevated-only settings and Web control endpoints.
- Configuration/: XML schema and dashboard HTML/JS.
- Web/WebActivation.cs: validated, backed-up Web patching.
- web/adult-content-guard.js: pre-play hook, personal manager and series menu UI.
- tools/: manual fallback and release/manifest packaging.
- tests/: mocked JS UI and Python tooling regression tests.

Run:
```sh
npm install --no-save jsdom
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -v
```

Source references: Jellyfin template https://github.com/jellyfin/jellyfin-plugin-template ;
Web 12.4 https://github.com/jellyfin/jellyfin-web/tree/v12.4 ;
Server 12.4 https://github.com/jellyfin/jellyfin/tree/v12.4 ;
official iOS wrapper https://github.com/jellyfin/jellyfin-ios#faq .
Web's actual itemContextMenu/actionSheet, item details, card builder, plugin
loader and playback manager were inspected. The three-dot action uses the
native menu close path and then opens an original approval dialog, not an
unsupported monkey-patch of a webpack module. See TEST-RESULTS.md.

## Manual acceptance checklist

1. Tag a test series adult. Check No stops playback; Yes without save asks
   again; Yes + save skips future warnings for that series. Try ordinary media.
2. Use series More → Content approval to revoke, and play again.
3. Save it directly in that menu. Check Settings → Content approvals shows
   the saved name/date. Revoke all; first cancel, then confirm.
4. Verify a different account's approvals remain unaffected, even non-admin.
5. Change a trigger tag and warning in Dashboard; confirm normal checks use the
   updated values. Restore your settings if this was a test.
6. Test the official iOS app and Chrome, including resume and auto-next.
   Native players, casting, SyncPlay and external players are not verified.
7. Optional: test dashboard remove/repair while clients are idle, then enable
   startup repair and restart. Keep your Web backups for recovery.
