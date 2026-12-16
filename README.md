# Jellyfin Adult Content Guard — 1.2.0.0

Target: Jellyfin Server **12.4**, Jellyfin Web **12.4**, .NET 10.
This release continues the source project you previously compiled. Same plugin GUID:
`a0a4f982-1d2d-4f47-8e21-bc0e55b2a190`.

## What it does

- Uses Jellyfin Web's real `PreplayIntercept` plugin type, registered in the built-in web plugin manager.
- Checks each video passing through the local web PlaybackManager before playback.
- Evaluates the episode/movie AND the parent series's rating, tags and custom title keywords.
- Shows a modal with Yes / No and an **unchecked** “Save approval for this series” checkbox when applicable.
- No (including Escape or backdrop) rejects the play attempt. Yes without checking the box approves this attempt only. Yes with checkbox saves the authenticated user's series approval on the server.
- Movies have a warning but no series checkbox. Series IDs are derived on the server. An approval is per user, not global. Disabling the remember option also disables reuse of existing approvals.
- New: every signed-in user can open **Settings → Content approvals** below Playback to view saved series by name and approval date, revoke one series, or revoke all after an explicit confirmation. No administrator privileges or developer console needed.
- Per-user API endpoints for details and bulk revocation; legacy list/revoke helpers remain available; administrator dashboard entry remains informational.
- No universal server playback veto. Native/external/remote players, casting, native fullscreen and non-web playback paths need separate testing. This is a *personal confirmation reminder*, not a security control. API check failure deliberately fails open and logs a warning.

## Update from 1.1.0.0

Stop Jellyfin. Back up the existing plugin directory and the existing Adult Content Guard
configuration XML. Move the old version's directory outside the plugins directory, then
extract the 1.2 binary release into a new versioned folder. **Do not delete the configuration
XML** under plugins/configurations. The plugin GUID and stored approvals schema are unchanged.
Rerun the updated activation script using the **1.2 source** to update the web JavaScript
and bump its cache-busting version. Restart Jellyfin, hard-refresh browsers and force-close/reopen
the iOS app. Keep your previous binary and web backup for rollback.

## Quick install (binary)

The separate release `AdultContentGuard-1.2.0.0.zip` contains the compiled plugin DLL and local
`meta.json` only, at the ZIP root. It does **not** contain Jellyfin server DLLs or change the web UI by itself.

1. Stop Jellyfin completely. Back up your data/config directory.
2. Move the previous AdultContentGuard plugin folder **outside** the plugins directory (do not leave the old DLL in another scanned folder).
   Keep the existing plugins/configurations XML. The GUID is unchanged so settings can carry over.
3. Make a new `AdultContentGuard_1.2.0.0` folder in the active Jellyfin plugins directory.
4. Extract the two files from the binary release ZIP into it. Do not extract the source ZIP here.
5. Start Jellyfin. Confirm Adult Content Guard is Active, version 1.2.0.0.
   There should also be an Adult Content Guard link in the dashboard's Plugins sidebar section.
6. Confirm that visiting `https://YOUR-SERVER[/base]/AdultContentGuard/ClientScript`
   returns JavaScript text (HTTP 200). This confirms the API controller and embedded asset load.
7. Activate the web interceptor below. The DLL alone does not change playback.

## Activate the shared Web / official Jellyfin iOS interface

The official iOS app wraps the web interface, so this integration is on the server's
Web installation, not in Chrome or on your phone. This release avoids a separate JS
injection plugin: the actual 12.4 web plugin loader supports a factory named on `window`.
The script must exist before the app loads the configured plugins.

Locate the directory containing the *server's* Jellyfin Web `index.html` AND `config.json`.
Check the server startup log for the web directory; location depends on installation:
- Windows often `C:\Program Files\Jellyfin\Server\jellyfin-web`
- Debian/Ubuntu packages often `/usr/share/jellyfin/web`
- Official Docker image often `/jellyfin/jellyfin-web` inside container; the web root may be
  read-only or ephemeral. Use a persistent web-root mount or custom image if necessary.

**Stop Jellyfin before editing.** Run the included Python 3.10+ tool with administrator
permissions appropriate to YOUR installation. Run on the server; no access is made to the user's account.

Windows PowerShell (from this source package):

```powershell
py -3 tools\activate_web.py install "C:\Program Files\Jellyfin\Server\jellyfin-web"
```

Linux:

```sh
sudo python3 tools/activate_web.py install /usr/share/jellyfin/web
```

The tool backs up the original files to a timestamped directory **outside** the web root,
copies the JS to the web directory, inserts a synchronous script tag immediately after
the opening head tag, and appends `AdultContentGuardWebPlugin` to `config.json`'s existing
plugins list. It does not replace the other plugins or unrelated config fields.
Use `--backup-dir /path/outside/webroot` to specify backup location.
Repeated installs update the same marked script block and do not duplicate the plugin entry.

### Manual alternative (no Python required for activation)

1. Back up `index.html` and `config.json` outside the web directory.
2. Copy `web/adult-content-guard.js` to the directory holding those two files.
3. Immediately after the opening head tag **before the app scripts**, insert:

```html
<!-- AdultContentGuard:begin -->
<script src="adult-content-guard.js?v=1.2.0"></script>
<!-- AdultContentGuard:end -->
```

4. In the existing `config.json` `plugins` array, append the JSON string
   `"AdultContentGuardWebPlugin"` (with a comma between entries). Preserve all other values.
5. Start Jellyfin. Hard-refresh the browser. Force-close the official iOS Jellyfin
   app and reopen it, signed in to the same server. If still cached, clear the web
   client's site data or disconnect/reconnect the server in the app as needed.

The web files can be overwritten by Jellyfin Web updates/re-created containers.
Reapply activation after upgrading, but verify the new web version still supports the hook first.

### Rollback

Stop Jellyfin. From this source package, run:

```sh
python3 tools/activate_web.py remove /path/to/jellyfin-web
```

Or on Windows use `py -3` instead of `python3`. The tool only removes our marked
script block, our specific config entry and our script. If other edits have been made
since activation they are preserved. If you edited manually, reverse the three steps
or restore the saved backups. Only then remove/disable the DLL if desired. Restart
and hard-refresh. To preserve remembered approvals, keep the plugin configuration XML.

## Manage approvals as a user

1. Open your own Jellyfin profile/avatar menu, then **Settings**.
2. Select **Content approvals** below Playback.
3. A dialog lists your saved series with their approval date. Use **Revoke** next to one
   series. The warning returns the next time you request flagged content from that series.
4. Choose **Revoke all approvals** and then **Confirm revoke all** to clear your own list.
   **Cancel** does nothing. If a request fails, the dialog shows the failure instead of
   removing the entry as if the change succeeded.
5. Use **Refresh** to retrieve changes made on another device. Close and reopen the dialog
   also fetches the server again. A removed/inaccessible series is listed without exposing
   its title and can still be revoked. Other accounts remain untouched.

The integration inserts a button into Jellyfin Web 12.4's Settings page using the
verified page ID and Playback settings class; a MutationObserver handles web navigation.
If the interface changes in a future Jellyfin release, its selector may need updating.
The settings action is intentionally hidden while viewing another user's settings.
The official iOS app uses the same server-hosted web interface. The 1.1 playback flow
was user-confirmed on iOS; the new 1.2 management UI needs device testing.

Debugging: from the signed-in web console, `AdultContentGuard.version` should be
`1.2.0`. `AdultContentGuard.openManager()` opens the same dialog and
`await AdultContentGuard.listApprovalDetails()` lists named approvals without altering them.
The older `listApprovals()` and `revoke(seriesId)` helpers remain unchanged.
No raw access token needs to be printed or copied.

A per-series three-dot-menu action, administrator settings form and fully automatic
Web activation are not included in this release.

## Testing on your server

1. In Jellyfin Web (desktop browser), open F12 → Console. Look for
   `[Adult Content Guard] 1.2 registered` or run `AdultContentGuard.registered`.
   If it is undefined, inspect index/config loading and cache; do not assume the prompt is working.
2. Add the tag `adult` to a **test series** in Jellyfin's Edit Metadata UI. The default
   exact tag rule is case-insensitive. Play one of its episodes.
3. Press No. Playback must not begin. Try again; press Yes WITHOUT checking the box.
   It should play once. Stop and play another episode; confirm the prompt reappears.
4. Now check the checkbox and press Yes. Play another episode, including through auto-next.
   Confirm no prompt. Test a second account: the prompt should still appear.
5. Open your Settings → Content approvals. Confirm the saved series name appears.
   Revoke it and confirm a warning returns. Save approval again and test Revoke all
   (including cancel before confirmation). Verify another user's saved approvals remain.
   For troubleshooting, `await AdultContentGuard.check("EPISODE_ID")` checks without
   initiating playback. Never paste access tokens into chat.
6. Repeat on your official iOS app, including Resume and auto-next. Play an ordinary
   untagged video and make sure it proceeds normally.

If the prompt never appears, look at the Network request `AdultContentGuard/Check`.
A 401/403 or 404 is not proof the media is safe: the interceptor logs and allows playback.
If it succeeds but returns false, verify the metadata and saved approval. If the
check endpoint works but the console has no registered message, fix the Web activation.
If loading breaks, rollback the web patch first.

## Detection settings

The existing `PluginConfiguration` XML in the active plugins/configurations folder is
retained. If manual XML editing is required, stop Jellyfin, back up XML, edit the named
properties, and restart. Defaults: exact ratings NC-17 / TV-MA / XXX, exact tags
adult / explicit / 18+ / pornographic, no title keywords. Ratings like TV-MA encompass
violence and language too; customise the list if you want only explicit tags.
The configuration model exposes Enabled, TriggerRatings, TriggerTags,
TriggerNameKeywords, WarningText, AskToRememberSeriesApproval, SeriesApprovals.
Admin settings UI is informational at present, not a form for editing XML.
Saved approval is intentionally an approval of the entire series including later
flagged episodes; revoke it if that is no longer desired.

## Why the repository details error occurs

A manual local plugin is not necessarily listed by a remote repository. The details view
can display “An error occurred while getting the plugin details from the repository.”
The binary's meta.json supplies installed metadata, but does not create a repository.
A matching hosted repository manifest is needed if you want catalog/details and updates.
If other plugins show the same error too, check server repository connectivity and logs.

## Build in Visual Studio

Use your existing Visual Studio + .NET 10 SDK installation. Open the csproj, Release build.
Package references Jellyfin.Controller and Jellyfin.Model 12.4.0 are restored by NuGet.
Missing XML documentation warnings are suppressed (CS1591 only). No new IDE workload.
Node/Python are optional for tests/activation/packaging, not C# compile.

```powershell
dotnet build Jellyfin.Plugin.AdultContentGuard/Jellyfin.Plugin.AdultContentGuard.csproj -c Release
py -3 tools/package.py
```

The Python packaging script reads the project version and target ABI, and writes the
DLL and generated meta.json as flat ZIP entries. Do not include server-owned Jellyfin
assemblies from the server or NuGet runtime. Output `dist/AdultContentGuard-1.2.0.0.zip`.

## Optional: host your own repository

You don't need a public repository for manual development. If you want the catalog,
host the compiled release ZIP on a reachable private web server or GitHub Release, e.g.
a release with tag v1.2.0.0. The repository must serve the final manifest and file
without requiring an interactive sign-in. Generate a matching manifest with the real URL:

```powershell
py -3 tools/package.py --source-url "https://YOUR-HOST/releases/AdultContentGuard-1.2.0.0.zip" --owner "YOUR-NAME"
```

To generate a manifest for the supplied already-built binary release ZIP instead of
rebuilding, add `--existing-zip PATH/AdultContentGuard-1.2.0.0.zip` to that command.
The tool then verifies the local metadata and hashes that file without rewriting it.

Replace the illustrative host with your actual reachable URL. Upload the ZIP used/generated
by THAT invocation unchanged (MD5 changes when the ZIP changes) and the generated
`dist/manifest.json` to your host. In Jellyfin Dashboard → Plugins → Repositories,
add a repository named Adult Content Guard with the DIRECT URL to manifest.json.
The matching GUID, assembly version, target ABI and checksum let Jellyfin identify
the plugin in the catalog. No manifest is hosted by this package. A catalog install
still requires the separate one-time Web activation above. Keep previous versions
in the manifest if you publish subsequent releases; the generator creates one version
entry, not a multi-release history. Auto-update defaults off in local metadata.

## Source and verification

This project is based on the previous source package that already built for you.
The integration was checked against the actual 12.4 upstream code, notably
`src/components/pluginManager.js`, `src/components/playback/playbackmanager.js`,
`src/scripts/settings/webSettings.js` and `src/constants/pluginType.ts`.
The real loader looks for a window-bound asynchronous class factory; its pre-play
call passes item and mediaType, and a rejected promise calls cancelPlayback().
The server source confirms `Jellyfin-UserId` and user-aware library lookup signatures.
The 12.4 server defaults to the modern MediaBrowser Authorization header; the client uses
that header instead of depending on legacy X-Emby-Token support. DTO properties are pinned
to camelCase because Jellyfin itself defaults to PascalCase.

- Web source: https://github.com/jellyfin/jellyfin-web/tree/v12.4
- Server source: https://github.com/jellyfin/jellyfin/tree/v12.4
- iOS web-wrapper FAQ: https://github.com/jellyfin/jellyfin-ios#faq
- Plugin repository specification: https://jellyfin.org/posts/plugin-updates/
- Template: https://github.com/jellyfin/jellyfin-plugin-template

Automated JS tests use mocked API responses and DOM, not a real iOS device.
Run `npm install --no-save jsdom` then `node --test tests/*.test.cjs`.
Run `python3 -m unittest discover -s tests -v` for activation/rollback tests.
See TEST-RESULTS.md for what was actually verified.
