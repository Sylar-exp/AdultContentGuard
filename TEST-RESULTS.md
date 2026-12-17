# Verification — 1.6.0.0 — 2026-12-17

## Verified

- .NET SDK 10.0.405 Release build, net10.0, actual Jellyfin.Controller
  and Jellyfin.Model 12.4.0 packages: **0 errors, 0 warnings**.
- Node/jsdom: **33 tests passed**, covering the existing preplay and management
  flows plus opt-out option visibility, cancellation, mutual exclusion, successful
  and failed saves, account change, and preference management.
- Python unittest: **4 tests passed**, including activation and package-manifest
  history/validation checks.
- Real Jellyfin Server 12.4 fixture: installed 1.5.0.0, seeded existing settings
  and per-account series approvals, then installed 1.6.0.0 using an isolated
  HTTP plugin catalog and Jellyfin's package installation endpoint. Jellyfin
  loaded 1.6.0.0 as Active after restarting. Existing settings and approvals
  survived. Startup repair refreshed the embedded Web script.
- Actual Jellyfin Web on headless Chromium, mobile-sized viewport (390×844),
  authenticated using a fixture-issued token: actual Play button showed the
  prompt; checkbox + No did not save, checkbox + Yes persisted opt-out, and
  personal Settings showed the disabled warning preference and restored it.
- Live API, two authenticated accounts (one non-admin): initially no opt-outs,
  account-specific opt-out and re-enable, subsequent flagged checks, persistence
  across restart, and independent series-approval revocation.
- Authentication/authorization: anonymous preference reads/writes refused,
  missing explicit opt-out choice rejected, spoofed account ID ignored, non-admin
  policy changes rejected. Admin policy suspends existing opt-outs and blocks new
  ones; clearing a preference remains possible. Legacy admin saves preserve the
  new policy. Global enable remains independent of the personal preference.
- The binary ZIP used in the local catalog test is the supplied release
  archive; MD5 7c1cc8b9943487e6d507e8e6f12f9563.

## Remaining checks

- Physical official iOS app and Chrome playback, resume/auto-next, remote and
  external clients remain user-side checks. The user confirmed the original
  1.1 playback flow on iOS.
- Public GitHub release workflow not triggered here; actual local catalog
  upgrade was verified independently. The repository owner should publish the
  new tagged source via the existing workflow.
- Windows permissions, Docker read-only mounts, and incompatible custom Web
  builds remain dependent on the installation.
- Warning remains advisory and fail-open if its API fails. It is not a substitute
  for Jellyfin parental controls. Remove Web activation before uninstall.
