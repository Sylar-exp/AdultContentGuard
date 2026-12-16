# Verification — 1.2.0.0 — 2026-12-16

## Verified

- .NET SDK 10.0.405: Release build targeting net10.0 against Jellyfin.Controller
  and Jellyfin.Model 12.4.0: **0 errors, 0 warnings**.
- Actual upstream Web 12.4 plugin manager, playback manager and personal settings
  source inspected. Settings insertion uses the existing personal settings page
  ID and Playback settings selector. Original pre-play plugin contract preserved.
- Installed a compiled 1.2.0.0 DLL in an isolated official Jellyfin Server 12.4.0
  Linux instance. Authenticated GET Plugins returned Active, version 1.2.0.0.
  Web activation, patched index, config and embedded ClientScript returned HTTP 200.
- Live server API using a synthetic TV series and two authenticated accounts
  (including a non-administrator): approval remains per-user, details returns the
  actual series name, available status and UTC date, legacy list still works.
  Single and bulk revoke remove only the requesting user's approvals even when
  another userId is supplied as a query parameter. Revocation restores the warning;
  a second user's approval is unchanged. Bulk revoke is idempotent.
  Unauthenticated details and bulk requests returned HTTP 401.
- Actual headless Chromium, mobile-sized 390x844 viewport, on the isolated
  Jellyfin Web 12.4 server: authentic login, real plugin registration, personal
  Settings Content approvals entry appeared, opened manager, displayed saved
  ACG Test Series with date, revoked it and displayed the empty state, closed manager.
  This is a browser integration check, not a physical iOS or Chrome device test.
- Node/jsdom: **15 passed** across playback and management tests. Existing Yes/No,
  optional remember, movie/ordinary video, fail-open, failed save behavior preserved.
  New tests cover settings insertion/remount, viewing another user's settings,
  safe title rendering, unavailable entries, refresh, individual and bulk revoke
  with confirmation/cancellation, request failure and account switching.
- Python unittest: **2 passed**, activation install/update/remove and invalid
  config refusal. Final packaged binary ZIP contains just DLL and meta.json.

## Not yet verified

- User confirmed the earlier 1.1.0.0 playback checklist on official iOS.
  New management UI on the physical iOS app, desktop Chrome, full browser
  playback and remote/native/casting/SyncPlay paths still require device testing.
- Other versions of Jellyfin Web or future changes to the personal settings page.
- No hosted catalog manifest is supplied. Local metadata is included; use the
  packaging tool to generate a manifest when a real host URL is known.

## Design choices and limitations

The management UI is in the personal Settings menu rather than the dashboard
or the series three-dot menu. Individual removal is immediate, bulk removal
requires confirmation. The same plugin GUID and persisted approval XML schema
are retained. Web activation is explicit and reversible, not automatic.
The existing playback check remains fail-open: this is an advisory reminder,
not a security or parental-control enforcement mechanism.
