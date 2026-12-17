# Changelog

## 1.6.1.0 — Permission-free Web loading

**IMPORTANT UPGRADE NOTICE — Windows installations that used the old Web
activation in v1.6.0.0 or earlier must temporarily run Jellyfin as administrator
for one-time legacy cleanup.** Update to 1.6.1.0, open Dashboard → Adult Content
Guard → **Clean up legacy Web files**, confirm, then restart Jellyfin normally.
If the previous references were already removed or this is a clean install,
elevation is not required. This is a migration step only; never run Jellyfin
permanently elevated. The middleware can normalize old references in memory
even before cleanup, but remove the on-disk references before uninstalling.

- Request-time ASP.NET Core middleware replaces startup Web file writes.
- Automatically injects the embedded client and registration in returned Web
  documents; works with read-only Web installations.
- Handles configured base URLs, full representations, conditional requests,
  HEAD responses and cache validators without changing unrelated assets.
- Normalizes known legacy script references and duplicate registration.
- Replaces repair controls with read-only integration status and an explicit,
  backed-up, one-time legacy cleanup action.
- Preserves all existing user and series approvals and detection settings.
- Adds Web transformation tests to the release workflow; publishes the migration
  note in GitHub Release notes and Jellyfin's repository changelog.

## 1.6.0.0

Account-wide warning opt-out, re-enable under personal Content approvals,
administrator opt-out policy, existing per-series approvals preserved.

## 1.5.0.0

Series menu approval management, administrator detection settings, backed-up
legacy Web activation and repository history support.
