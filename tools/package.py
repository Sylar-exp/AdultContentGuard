#!/usr/bin/env python3
"""Create the binary ZIP and, optionally, a repository manifest with real URL and checksum."""
import argparse, datetime, hashlib, json, pathlib, zipfile, xml.etree.ElementTree as ET
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROJECT = ROOT / 'Jellyfin.Plugin.AdultContentGuard'
DLL = 'Jellyfin.Plugin.AdultContentGuard.dll'
GUID = 'a0a4f982-1d2d-4f47-8e21-bc0e55b2a190'
DESCRIPTION = 'Confirm mature video playback and optionally remember approval per series.'
CHANGELOG = "IMPORTANT — Upgrading from v1.6.0.0 or earlier with legacy Web activation: Windows users must temporarily start Jellyfin as administrator for one-time legacy reference cleanup (Dashboard > Adult Content Guard > Clean up legacy Web files; then restart normally). Clean installs need no elevation. Replaces startup Web file modification with read-only HTTP response middleware, automatically injects the current embedded client and preserves all saved approvals/preferences."

def version_key(version):
    parts = version.split('.')
    if not 2 <= len(parts) <= 4 or any(not p.isdigit() for p in parts):
        raise ValueError(f'Invalid archive version: {version}')
    return tuple(int(p) for p in parts) + (0,) * (4-len(parts))

def merge_manifest(history, entry, release, replace_version=False):
    """Retain all other plugins and the guard's previously published versions."""
    if not isinstance(history, list) or not all(isinstance(x, dict) for x in history):
        raise ValueError('Manifest history must be an array of plugin objects')
    matching = [x for x in history if str(x.get('guid', '')).lower() == GUID]
    if len(matching) > 1:
        raise ValueError('Duplicate Adult Content Guard entries in manifest')
    if not matching:
        return [*history, dict(entry, versions=[release])]
    old = matching[0]
    versions = old.get('versions')
    if not isinstance(versions, list) or not all(isinstance(x, dict) and isinstance(x.get('version'), str) for x in versions):
        raise ValueError('Invalid versions array in manifest history')
    keys = [version_key(x['version']) for x in versions]
    if len(set(keys)) != len(keys):
        raise ValueError('Duplicate versions in manifest history')
    key = version_key(release['version'])
    same = next((x for x in versions if version_key(x['version']) == key), None)
    if same and not replace_version:
        if any(same.get(k) != release.get(k) for k in ('checksum', 'targetAbi', 'sourceUrl')):
            raise ValueError('Version already published with different bytes/URL/ABI; increment version or explicitly --replace-version')
        release = same
    remaining = [x for x in versions if version_key(x['version']) != key]
    updated = dict(old, **entry)
    updated['versions'] = sorted([*remaining, release], key=lambda x:version_key(x['version']), reverse=True)
    return [updated if x is old else x for x in history]

def main():
    p = argparse.ArgumentParser(description=__doc__)
    inputs = p.add_mutually_exclusive_group()
    inputs.add_argument('--dll', type=pathlib.Path)
    inputs.add_argument('--existing-zip', type=pathlib.Path, help='Create a catalog entry for an already-built release without changing its bytes')
    p.add_argument('--output', type=pathlib.Path, default=ROOT / 'dist')
    p.add_argument('--source-url', help='Actual hosted HTTPS URL for the release ZIP (omit for manual installation)')
    p.add_argument('--manifest-history', type=pathlib.Path, help='Merge into this existing manifest without dropping previous versions or unrelated plugins')
    p.add_argument('--replace-version', action='store_true', help='Explicitly replace a conflicting same-version entry (prefer incrementing version)')
    p.add_argument('--owner', default='Adult Content Guard')
    args = p.parse_args()
    project = ET.parse(PROJECT / 'Jellyfin.Plugin.AdultContentGuard.csproj')
    version = project.findtext('.//AssemblyVersion')
    framework = project.findtext('.//TargetFramework')
    abi = project.find(".//PackageReference[@Include='Jellyfin.Controller']").attrib['Version'] + '.0'
    dll = args.dll or PROJECT / 'bin' / 'Release' / framework / DLL
    if not args.existing_zip and (not dll.is_file() or dll.read_bytes()[:2] != b'MZ'):
        p.error('Build Release first; compiled plugin DLL not found.')
    if (args.manifest_history or args.replace_version) and not args.source_url:
        p.error('Manifest options require --source-url')
    if args.source_url:
        address = urlparse(args.source_url)
        if address.scheme not in ('http', 'https') or not address.netloc or address.username or address.password or address.fragment:
            p.error('--source-url must be a full reachable HTTP(S) URL')
    args.output.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    entry = dict(guid=GUID, name='Adult Content Guard', description=DESCRIPTION,
                 overview='Playback confirmation for Jellyfin Web and compatible web-wrapper clients.',
                 owner=args.owner, category='General')
    release = dict(version=version, changelog=CHANGELOG, targetAbi=abi, timestamp=timestamp)
    local = dict(entry, **release, status=0, autoUpdate=False, assemblies=[DLL])
    zip_path = args.output / f'AdultContentGuard-{version}.zip'
    if args.source_url and not args.existing_zip and zip_path.exists() and (args.manifest_history or (args.output / 'manifest.json').exists()):
        p.error('A release ZIP already exists alongside manifest history; use --existing-zip to preserve its bytes or a new version/output directory.')
    if args.existing_zip:
        zip_path = args.existing_zip.resolve()
        with zipfile.ZipFile(zip_path) as z:
            if sorted(z.namelist()) != sorted([DLL, 'meta.json']):
                p.error('Not a matching flat Adult Content Guard binary release ZIP')
            existing = json.loads(z.read('meta.json'))
            if any(existing.get(k) != v for k, v in {'guid': GUID, 'version': version, 'targetAbi': abi}.items()):
                p.error('Existing release metadata does not match this source version')
            if z.read(DLL)[:2] != b'MZ':
                p.error('Invalid DLL')
            release['timestamp'] = existing['timestamp']
    else:
        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
            z.write(dll, DLL)
            z.writestr('meta.json', json.dumps(local, indent=2) + '\n')
    checksum = hashlib.md5(zip_path.read_bytes()).hexdigest()
    print(f'{zip_path}\nMD5: {checksum}')
    if args.source_url:
        manifest = args.output / 'manifest.json'
        # An existing output is history by default. Read/validate before writing.
        history_path = args.manifest_history or (manifest if manifest.exists() else None)
        try:
            history = json.loads(history_path.read_text(encoding='utf-8-sig')) if history_path else []
            result = merge_manifest(history, entry, dict(release, sourceUrl=args.source_url, checksum=checksum), args.replace_version)
        except (OSError, ValueError) as error:
            p.error(str(error))
        import tempfile, os
        tmp = None
        try:
            with tempfile.NamedTemporaryFile(dir=manifest.parent, suffix='.tmp', delete=False, mode='w', encoding='utf-8') as handle:
                tmp = pathlib.Path(handle.name)
                handle.write(json.dumps(result, indent=2) + '\n')
            os.replace(tmp, manifest)
        finally:
            if tmp: tmp.unlink(missing_ok=True)
        print(f'{manifest}: upload the ZIP unchanged to --source-url and host this manifest.')

if __name__ == '__main__':
    main()
