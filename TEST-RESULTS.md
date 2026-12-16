# Verification — 2026-12-16

## Verified

- .NET SDK 10.0.405: Release build targeting net10.0 with actual NuGet
  Jellyfin.Controller and Jellyfin.Model 12.4.0 packages: **0 errors, 0 warnings**.
- Exact upstream Web 12.4 source inspected: the factory contract is a window-bound
  async function returning a class with type preplayintercept. It receives
  ServerConnections and playbackManager; rejecting intercept() cancels the attempt.
- Installed the final compiled ZIP in an isolated official Jellyfin Server 12.4.0
  Linux instance. Log: Loaded plugin: Adult Content Guard 1.1.0.0.
  Authenticated GET Plugins returned Active, version 1.1.0.0.
- Actual Web 12.4 web root activated. Server returned HTTP 200 for patched web/index.html,
  web/config.json, and the embedded /AdultContentGuard/ClientScript endpoint.
- Live authenticated server API, synthetic TV series and episodes: series tag adult
  triggered the warning on episode despite no episode tag; check resolved real series ID.
  POST approval succeeded; second episode no longer required confirmation. GET approval
  listed series. DELETE approval restored required confirmation on second episode.
  The plugin wrote its configuration XML. These checks do not depend on mocked server.
- Node/jsdom: 7 passed. No rejects promise; Yes without save prompts again; Yes with
  save submits server series ID, skips next warning, and can revoke; ordinary media
  not prompted; movie without series checkbox; check outage fails open; failed save
  doesn't cancel approved playback. JS syntax passed.
- Python: 2 activation tests passed (idempotent install/update/remove with unrelated
  config preservation and invalid-config refusal); tested the patch against the
  actual 12.4 web installation. Manifest generator validated MD5 and GUID against
  the packaged binary ZIP.

## Not yet verified

- Physical browser playback / actual iOS device. Attempted a headless Chromium integration
  run but the installed Chromium launcher had no executable, and the replacement browser
  download was blocked. The live server API and mocked client tests passed, but the
  whole browser play action and iOS playback handoff have not been exercised.
- Remote players, native fullscreen, casting/SyncPlay, or other Web versions.
- Per-user isolation across multiple logged-in user sessions was not live-tested;
  the API uses the real authenticated user claim and stores approvals by user/series.
- Repository is not hosted. The local meta.json is real; generate and host the catalog
  manifest after deciding the release ZIP's URL.

## Design choices

Single Yes/No modal with unchecked optional checkbox, rather than a second native
confirm dialog. Uses a reversible server-side Web root patch instead of third-party
script injector or client modifications. Plugin is a warning, not security enforcement:
if its API fails, the client logs the failure and permits ordinary playback.
