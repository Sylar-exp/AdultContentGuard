# Verification — 1.6.1.0 — 2026-12-17

## Verified

- .NET SDK 10.0.405 / Jellyfin.Controller and Jellyfin.Model 12.4.0: Release
  compilation succeeded with **0 warnings and 0 errors**.
- Node/jsdom: **33 passed** (existing playback, approval, management and
  account opt-out behaviors).
- Python unittest: **4 passed** (legacy tool and packaging manifest history).
- C# transformation suite: **12 passed** (fresh injection, normalization of
  duplicate static and managed tags, invalid/unknown HTML rejection, JSON
  entry preservation and validation, UTF-8/BOM/size limits).
- Actual Jellyfin Server 12.4 fixture with v1.6.0.0 configuration and previous
  approvals, upgraded by placing the compiled v1.6.1.0 package in the plugin
  directory. Jellyfin reported it Active. Old warning and series approvals
  persisted, and the old MaintainWebActivation=true was safely ignored.
- Read-only Web directory (Linux mode bits, unprivileged process; a write
  probe was denied). Seeded a previous managed bootstrap, duplicate legacy
  static reference and duplicate plugin registration. HTTP index and JSON
  returned exactly one current reference/registration. File checksums did
  not change, no temporary file remained, and unrelated JS was unchanged.
- Admin-only cleanup endpoint: anonymous/non-admin rejected; obsolete
  activation endpoints refused; explicit cleanup on read-only Web root failed
  with a permission error and original files retained. After temporarily
  granting fixture write permission, cleanup succeeded and both backup
  checksums matched the previous originals. No permanent permissions needed.
- Restarted using cleaned Web files made read-only again under /acg-test.
  Old account preference persisted across restart, was cleared and warning
  check restored. Both routes were served correctly, including /web/ and
  /web redirect, HEAD lengths, requests with compression negotiation, Range
  and stale conditional cache headers. Transformed responses used no-store
  and had actual content lengths. A local reverse proxy additionally served
  gzip-compressed transformed HTML/JSON with no-store preserved.
- Actual headless Chromium (390x844 mobile viewport), custom base URL and
  read-only Web: embedded script registered as 1.6.1; native Play button
  prompted; checkbox+No did not opt out; checkbox+Yes saved; personal
  Settings restored warnings; next flagged episode prompted after reload.
- Actual headless Chromium (1280x800 desktop viewport): dashboard runtime
  status, absence of old activation controls, read-only refresh and saving
  admin settings without the retired field all verified.
- Removed the plugin after legacy cleanup, restarted under the custom base URL,
  and verified the original Web files served byte-for-byte and the plugin
  script endpoint returned 404.
- Release archive flat DLL + meta.json, MD5 00213e5e41311eab951e7f8742356373.
  Generated test manifest retained both historical releases; new version
  checksum and explicit administrator migration warning verified. No remote
  manifest or release was published.

## Remaining checks

Physical official iOS and Windows ACL/UAC behavior need testing on the user's
installation, despite the earlier user-confirmed v1.6.0.0 clients and the Linux
read-only test. Other reverse proxy configurations, custom Web builds, external
Web hosting and native clients are not guaranteed. Coexisting plugins that
rewrite the same response should be checked. The guard remains advisory, with
the same fail-open behavior for unavailable checks. Previously modified Web
files must be cleaned up before uninstalling; normal 1.6.1.0 installs never
write to the Web root. No real GitHub Actions run was triggered here.
