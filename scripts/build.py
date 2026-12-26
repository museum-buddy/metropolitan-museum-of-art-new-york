#!/usr/bin/env python3
"""Discover content modules, validate, and build a portable static site."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
SLUG = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def safe_path(root, value):
    if not isinstance(value, str) or not value or any(x in value for x in ('\\', '%', '?', '#', ':')):
        raise ValueError(f'Invalid module path: {value}')
    if value.startswith('/') or any(p in ('', '.', '..') for p in value.split('/')):
        raise ValueError(f'Invalid module path: {value}')
    path = (root / value).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError(f'Module path escaped root: {value}')
    return path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(module):
    m = read(module / 'manifest.json')
    require(bool(SLUG.fullmatch(m['slug'])) and m['guideId'] == m['slug'], 'Invalid guide slug')
    d = read(safe_path(module, m['dataFile']))
    a = read(safe_path(module, m['attributionFile']))
    # Schema validation is a development check; the served app needs no packages.
    from jsonschema import Draft202012Validator, FormatChecker
    Draft202012Validator(read(safe_path(module, m['schemaFile'])), format_checker=FormatChecker()).validate(d)
    require(d['guideId'] == a['guideId'] == m['guideId'], 'Guide identity mismatch')
    stops = d['stops']
    ids = {s['stableId']: s for s in stops}
    require(len(ids) == len(stops) == len({s['id'] for s in stops}) == len({s['order'] for s in stops}), 'Duplicate stop identity')
    require({s['order'] for s in stops} == set(range(1, len(stops) + 1)), 'Invalid display order')
    parts = {p['id'] for p in d['parts']}
    require(all(s['part'] in parts and s['galleries'] and all(k in s for k in ('historicalBackground', 'evidenceNote', 'meaning')) for s in stops), 'Missing stop content')
    for stop in stops:
        for scripture in stop['scriptures']:
            if 'excerpt' not in scripture:
                continue
            reference = re.fullmatch(r'(.+) (\d+):(.+)', scripture['reference'])
            quoted = re.fullmatch(r'(.+) (\d+):(\d+)(?:–(\d+))?', scripture['excerptReference'])
            require(reference is not None and quoted is not None, 'Invalid scripture reference')
            require(reference.groups()[:2] == quoted.groups()[:2], 'Quoted chapter mismatch')
            ranges = [list(map(int, re.split('[–-]', r.strip()))) for r in reference[3].split(',')]
            first, last = int(quoted[3]), int(quoted[4] or quoted[3])
            require(any(r[0] <= first <= last <= r[-1] for r in ranges), 'Quote is outside original scripture range')
            require(last - first <= 1, 'Quote at most two verses; link to WOL for the rest')
            require(scripture['wolUrl'].split('#')[0] == scripture['excerptUrl'].split('#')[0], 'Scripture source URL mismatch')
    for key in ('schedule', 'compactSchedule'):
        seen = []
        for b in d[key]:
            require(all(i in ids for i in b['stopIds']), 'Unknown course stop')
            require([ids[i]['order'] for i in b['stopIds']] == b['stopOrders'], 'Course order mismatch')
            require('visitMinutes' not in b or len(b['visitMinutes']) == len(b['stopIds']), 'Visit minutes mismatch')
            seen.extend(b['stopIds'])
        require(len(seen) == len(set(seen)), 'Duplicate course stop')
        if key == 'schedule':
            require(set(seen) == set(ids), 'Full course missing stops')
    objects = [o for s in stops for o in s['objects']]
    references = [o for s in stops for o in s.get('referenceObjects', [])]
    require(all(o.get('isMetOnView') is False for o in references), 'External reference must be marked')
    assets = {x['assetId']: x for x in a['assets']}
    require(len(assets) == len(a['assets']) == len(objects) + len(references), 'Asset count mismatch')
    for o in objects + references:
        asset = assets[o['assetId']]
        require(asset['localPath'] == o['imageLocalPath'] and asset['officialPage'] == o['pageUrl'], 'Asset metadata mismatch')
        if asset['localPath']:
            image = safe_path(module, asset['localPath']).read_bytes()
            require(len(image) == asset['bytes'] and hashlib.sha256(image).hexdigest() == asset['sha256'], 'Image checksum mismatch')
        else:
            require(asset['status'] in ('official-link-only', 'remote-fallback'), 'Invalid restricted image state')
    stats = dict(stopCount=len(stops), artworkCount=len(objects), externalReferenceCount=len(references), localImageCount=sum(bool(x['localPath']) for x in assets.values()))
    require(all(m['stats'][k] == v for k, v in stats.items()), 'Manifest count mismatch')
    require(safe_path(module, m['coverImageLocalPath']).is_file(), 'Missing cover')
    if m['slug'] == 'metropolitan-museum-of-art-new-york':
        require((len(stops), len(objects), len(references)) == (46, 60, 1), 'Met count mismatch')
    return m, d


def load_map(module, m, d):
    """Optional floor maps; every room must sit inside its floor image."""
    if 'mapFile' not in m:
        return None
    plan = read(safe_path(module, m['mapFile']))
    rooms = {}
    for floor in plan['floors']:
        require(safe_path(module, floor['image']).is_file(), 'Missing floor map')
        for room, point in floor['rooms'].items():
            require(room not in rooms and len(point) == 2 and all(0 < v < 1 for v in point), f'Invalid map room: {room}')
            rooms[room] = floor['id']
    require({g for s in d['stops'] for g in s['galleries']} <= set(rooms), 'Gallery missing from map')
    require(set(plan['closed']) <= set(rooms), 'Unknown closed room')
    return plan


def part_cards(d):
    cards = []
    for part in d['parts']:
        stops = [s for s in d['stops'] if s['part'] == part['id']]
        cover = next((o['assetId'] for s in stops for o in s['objects'] if o['imageLocalPath']), None)
        cards.append(dict(id=part['id'], title=part['title'], description=part['description'], stopCount=len(stops), cover=cover))
    return cards


# Museum Wi-Fi is slow: serve small WebP copies and keep the verified originals as fallback.
DERIVED = {'thumb': (240, 68), 'view': (900, 74)}


def derive_images(source, target, assets):
    from PIL import Image
    for asset in assets:
        if not asset['localPath']:
            continue
        require(bool(re.fullmatch(r'[A-Za-z0-9_-]+', asset['assetId'])), 'Invalid asset id')
        original = safe_path(source, asset['localPath'])
        for name, (size, quality) in DERIVED.items():
            dest = target / 'derived' / name / f"{asset['assetId']}.webp"
            if dest.exists() and dest.stat().st_mtime >= original.stat().st_mtime:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(original) as image:
                image = image.convert('RGB')
                image.thumbnail((size, size))
                image.save(dest, 'WEBP', quality=quality, method=6)


def discover(root):
    modules = [root] if (root / 'manifest.json').is_file() else []
    content = root / 'content' / 'guides'
    if content.exists():
        for path in sorted(content.iterdir()):
            if path.is_dir() and (path / 'manifest.json').is_file():
                require(not path.is_symlink() and path.resolve().is_relative_to(content.resolve()), 'Module symlink is not allowed')
                modules.append(path)
    return modules


def build(root=ROOT, output=None):
    root = Path(root).resolve()
    output = Path(output or root / 'dist').resolve()
    require(output != root and not root.is_relative_to(output), 'Build output must not contain source')
    entries, sources, used = [], [], set()
    for module in discover(root):
        m, d = validate(module)
        slug = m['slug']
        require(slug not in used, f'Duplicate guide: {slug}')
        if module != root:
            require(module.name == slug, 'Module folder must match slug')
        used.add(slug)
        # Merge catalog metadata without replacing other modules in the catalog.
        catalog_path = module / 'catalog-entry.json'
        entry = read(catalog_path) if catalog_path.exists() else {}
        blocks = d[d['recommendedSchedule']]
        def minute(t):
            h, minute = map(int, t.split(':'))
            return h * 60 + minute
        entry.update(slug=slug, base=f'content/guides/{slug}', manifest=m,
                     recommendedMinutes=minute(blocks[-1]['end']) - minute(blocks[0]['start']))
        entry['parts'] = part_cards(d)
        plan = load_map(module, m, d)
        if plan:
            entry['map'] = plan
        entries.append(entry)
        sources.append((module, m))
    require(bool(entries), 'No guide manifests found')
    # Check all modules before writing output. Never remove user directories.
    output.mkdir(parents=True, exist_ok=True)
    shutil.copy2(root / 'index.html', output / 'index.html')
    shutil.copytree(root / 'app', output / 'app', dirs_exist_ok=True)
    for module, m in sources:
        target = output / 'content' / 'guides' / m['slug']
        target.mkdir(parents=True, exist_ok=True)
        # Only public content is copied; no server secrets or project files.
        files = {'manifest.json', m['dataFile'], m['schemaFile'], m['attributionFile'], m['coverImageLocalPath']}
        attribution = read(safe_path(module, m['attributionFile']))
        files.update(a['localPath'] for a in attribution['assets'] if a['localPath'])
        if 'mapFile' in m:
            files.update(f['image'] for f in read(safe_path(module, m['mapFile']))['floors'])
        if (module / 'catalog-entry.json').exists():
            files.add('catalog-entry.json')
        for relative in files:
            source = safe_path(module, relative)
            dest = safe_path(target, relative)
            dest.parent.mkdir(parents=True, exist_ok=True)
            if dest.suffix == '.json':
                dest.write_text(json.dumps(read(source), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
            else:
                shutil.copy2(source, dest)
        derive_images(module, target, attribution['assets'])
    (output / 'guides.json').write_text(json.dumps(entries, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'PASS: built {len(entries)} guides → {output}')
    return entries


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    build(output=args.output)
