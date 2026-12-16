# Verification — 1.5.0.0 — 2026-12-16

## Verified

- .NET SDK 10.0.405, Release build targeting net10.0 against actual Jellyfin
  Controller and Model 12.4.0 NuGet packages: **0 errors, 0 warnings**.
- Installed and loaded the compiled 1.5.0.0 plugin on an isolated official
  Jellyfin Server 12.4.0 Linux fixture. GET Plugins returned Active and 1.5.0.0.
- Actual server API: tried two authenticated users, including a non-admin;
  legacy check, save, list, details, single and bulk revoke all worked and
  kept approvals separate. Series state resolved the actual series; episode as
  series ID returned HTTP 404. Anonymous requests rejected.
- Real elevated policy: non-admin requests to ALL configuration and Web control
  endpoints returned 403, unauthenticated requests 401. Missing fields and
  overlong rule validation returned 400. Settings normalized duplicates,
  custom warning/rules saved, and disabling remembered approval restored the
  prompt and prevented additional save requests. The previously stored approval
  survived settings saves and could be reused after re-enabling.
- Live Jellyfin Web via headless Chromium mobile-sized viewport (390×844):
  authentic login, actual registered preplay plugin, existing Settings manager
  opened, displayed names, and revoked. Series details native More menu showed
  Content approval; opening it and explicitly saving/revoking succeeded.
  The native action sheet closed correctly. Actual dashboard configuration page
  loaded, saved and restored the warning, removed and reactivated Web integration.
- Live managed activation: migrated marked static bootstrap, HTTP 200 activated
  index and config, verified idempotence (second apply made no backup/change),
  remove and activate again. Unexpected content inside markers rejected with
  HTTP 409; both files unchanged. Backups created outside Web root.
- Live Chromium desktop-sized viewport (1280×800), starting with Web entirely
  unactivated: admin dashboard loaded independently of the missing Web script,
  dashboard Activate / repair succeeded, reload registered the current embedded
  version. No manual script injection or Python required.
- Live startup repair: enabled the startup checkbox via authenticated API and
  saved a series approval; stopped the fixture, removed the Web markers/config
  entry to simulate a Web update, restarted. Server restored the patch at startup.
  Existing XML approval survived restart. Removing integration disabled auto
  repair and retained approval.
- Node/jsdom: **21 tests passed**: previous 15 playback/management tests, plus
  six series-menu tests covering explicit save/revoke, non-series rejection,
  disabled remembering with stored approval, account switch, failed write, and
  card targeting. Includes mocked DOM and API, not physical iOS.
- Python unittest: **4 tests passed** covering manual activation update/remove,
  malformed config rejection, catalog history merge, same-version conflict
  rejection, and duplicate or invalid manifests. Actual compiled release's
  generated catalog MD5 matched the ZIP bytes; old release and other plugin
  entries were retained. The catalog test uses scratch-only synthetic host URLs;
  no placeholder manifest is distributed.

## Remaining checks

- Real official iOS v1.5.0.0 and desktop Chrome playback, auto-next/resume and
  other remote or external players are still user-side checks. User verified
  v1.1 playback on iOS. Browser-side menu was tested on a real mobile-sized
  Chromium viewport; series card menu was exercised by mocked DOM tests.
- Windows file permissions, Docker bind mounts, multiple Web builds, and
  actual network-served repository installation not tested here.
- A write failure during rollback/crash may require manual backup restore;
  valid/invalid marker handling, actual backup creation and idempotence were
  tested, but disk failure and process interruption were not injected.
- Repository hosting is intentionally not performed. Use the provided generator
  once your real URL is known.
- Warning remains advisory and fail-open on API failure. The automatic Web
  modification is opt-in, limited to the official Server 12.4 ABI and depends
  on compatibility of the installed Web build. Future Web DOM changes can
  require selector updates. Remove Web activation before disabling/uninstalling.
