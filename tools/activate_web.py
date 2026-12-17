#!/usr/bin/env python3
"""Legacy on-disk activation (historical fallback only). Not needed for 1.6.1 middleware."""
import argparse, datetime, json, os, pathlib, re, shutil, tempfile

KEY = "AdultContentGuardWebPlugin"
SCRIPT = "adult-content-guard.js"
MARKER = '<!-- AdultContentGuard:begin -->'
END = '<!-- AdultContentGuard:end -->'
BLOCK = f'{MARKER}\n<script src="{SCRIPT}?v=1.6.1"></script>\n{END}'
PATTERN = re.compile(re.escape(MARKER) + r'.*?' + re.escape(END), re.S)

def write_atomic(path, data):
    # Preserve permission bits (ownership follows user performing activation).
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        name = pathlib.Path(tmp.name)
        tmp.write(data)
    try:
        if path.exists():
            shutil.copymode(path, name)
        else:
            os.chmod(name, 0o644)
        os.replace(name, path)
    finally:
        name.unlink(missing_ok=True)

def edit(webroot, mode, backup_root, source):
    index, config, script = (webroot / n for n in ('index.html', 'config.json', SCRIPT))
    html = index.read_text(encoding='utf-8-sig')
    cfg = json.loads(config.read_text(encoding='utf-8-sig'))
    if not isinstance(cfg, dict) or not isinstance(cfg.get('plugins'), list):
        raise ValueError("config.json must contain the existing plugins array; no files changed.")
    if html.count(MARKER) != html.count(END) or html.count(MARKER) > 1:
        raise ValueError("Unexpected activation markers; no files changed.")
    if MARKER in html:
        match = PATTERN.search(html)
        if not match or not re.fullmatch(r'\s*<script\s+src="(?:adult-content-guard\.js|\.\./AdultContentGuard/ClientScript)(?:\?v=[0-9.]+)?"></script>\s*',
                                         match.group()[len(MARKER):-len(END)]):
            raise ValueError("Unexpected content inside activation markers; no files changed.")
    outside = PATTERN.sub('', html)
    if 'adult-content-guard.js' in outside.lower() or '../adultcontentguard/clientscript' in outside.lower():
        raise ValueError("Unmarked Adult Content Guard inclusion; no files changed.")
    if script.exists() and not script.read_text(encoding='utf-8-sig').startswith('/* Adult Content Guard'):
        raise ValueError(f"Refusing to overwrite or remove unrelated {script.name}")
    if mode == 'install':
        js = source.read_bytes()
        if not js.startswith(b'/* Adult Content Guard'):
            raise ValueError("Unexpected script source")
        if MARKER in html:
            html = PATTERN.sub(lambda _: BLOCK, html)
        else:
            m = re.search(r'<head(?:\s[^>]*)?>', html, re.I)
            if not m:
                raise ValueError("index.html has no head element")
            html = html[:m.end()] + '\n' + BLOCK + html[m.end():]
        if KEY not in cfg['plugins']:
            cfg['plugins'].append(KEY)
    else:
        html = PATTERN.sub('', html)
        cfg['plugins'] = [p for p in cfg['plugins'] if p != KEY]
    config_data = (json.dumps(cfg, ensure_ascii=False, indent=2) + '\n').encode()
    # Backups live OUTSIDE the served web root.
    if backup_root.resolve().is_relative_to(webroot.resolve()):
        raise ValueError("Backup directory must be outside the web root")
    backup = backup_root / datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    backup.mkdir(parents=True, exist_ok=False)
    files = (index, config, script)
    for path in files:
        if path.exists():
            shutil.copy2(path, backup / path.name)
    try:
        if mode == 'install':
            write_atomic(script, js)
            write_atomic(index, html.encode())
            write_atomic(config, config_data)  # register only after factory exists
        else:
            write_atomic(config, config_data)  # unregister first
            write_atomic(index, html.encode())
            script.unlink(missing_ok=True)
    except Exception:
        for path in files:
            saved = backup / path.name
            if saved.exists():
                write_atomic(path, saved.read_bytes())
            else:
                path.unlink(missing_ok=True)
        raise
    print(f'{mode} complete. Backup: {backup}')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['install', 'remove'])
    parser.add_argument('webroot', type=pathlib.Path, help='Actual server-side Jellyfin Web directory')
    parser.add_argument('--backup-dir', type=pathlib.Path, help='Backup directory outside webroot')
    parser.add_argument('--script', type=pathlib.Path,
                        default=pathlib.Path(__file__).resolve().parents[1] / 'web' / SCRIPT)
    args = parser.parse_args()
    webroot = args.webroot.resolve()
    edit(webroot, args.mode, args.backup_dir or webroot.parent / 'adult-content-guard-web-backups', args.script)

if __name__ == '__main__':
    main()
