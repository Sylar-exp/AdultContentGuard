#!/usr/bin/env python3
"""Create the binary ZIP and, optionally, a repository manifest with real URL and checksum."""
import argparse, datetime, hashlib, json, pathlib, zipfile, xml.etree.ElementTree as ET
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROJECT = ROOT / 'Jellyfin.Plugin.AdultContentGuard'
DLL = 'Jellyfin.Plugin.AdultContentGuard.dll'
GUID = 'a0a4f982-1d2d-4f47-8e21-bc0e55b2a190'
DESCRIPTION = 'Confirm mature video playback and optionally remember approval per series.'
CHANGELOG = 'Adds per-user approval management in Jellyfin Web settings, named series, individual revocation and confirmed bulk revocation.'

def main():
    p = argparse.ArgumentParser(description=__doc__)
    inputs = p.add_mutually_exclusive_group()
    inputs.add_argument('--dll', type=pathlib.Path)
    inputs.add_argument('--existing-zip', type=pathlib.Path, help='Create a catalog entry for an already-built release without changing its bytes')
    p.add_argument('--output', type=pathlib.Path, default=ROOT / 'dist')
    p.add_argument('--source-url', help='Actual hosted HTTPS URL for the release ZIP (omit for manual installation)')
    p.add_argument('--owner', default='Adult Content Guard')
    args = p.parse_args()
    project = ET.parse(PROJECT / 'Jellyfin.Plugin.AdultContentGuard.csproj')
    version = project.findtext('.//AssemblyVersion')
    framework = project.findtext('.//TargetFramework')
    abi = project.find(".//PackageReference[@Include='Jellyfin.Controller']").attrib['Version'] + '.0'
    dll = args.dll or PROJECT / 'bin' / 'Release' / framework / DLL
    if not args.existing_zip and (not dll.is_file() or dll.read_bytes()[:2] != b'MZ'):
        p.error('Build Release first; compiled plugin DLL not found.')
    if args.source_url:
        address = urlparse(args.source_url)
        if address.scheme not in ('http', 'https') or not address.netloc:
            p.error('--source-url must be a full reachable HTTP(S) URL')
    args.output.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    entry = dict(guid=GUID, name='Adult Content Guard', description=DESCRIPTION,
                 overview='Playback confirmation for Jellyfin Web and compatible web-wrapper clients.',
                 owner=args.owner, category='General')
    release = dict(version=version, changelog=CHANGELOG, targetAbi=abi, timestamp=timestamp)
    local = dict(entry, **release, status=0, autoUpdate=False, assemblies=[DLL])
    zip_path = args.output / f'AdultContentGuard-{version}.zip'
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
        entry['versions'] = [dict(release, sourceUrl=args.source_url, checksum=checksum)]
        manifest = args.output / 'manifest.json'
        manifest.write_text(json.dumps([entry], indent=2) + '\n', encoding='utf-8')
        print(f'{manifest}: upload the ZIP unchanged to --source-url and host this manifest.')

if __name__ == '__main__':
    main()
