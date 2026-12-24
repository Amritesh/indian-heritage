#!/usr/bin/env python3
"""Read-only preflight for rebuilt banknote packages against live Supabase rows.

python3 scripts/reconcile-banknote-ids.py --snapshot /path/to/read-only-snapshot.json --out /path/to/plan
python3 scripts/reconcile-banknote-ids.py --fetch-live --out /path/to/plan

Never sends POST/PATCH/DELETE and never changes source packages. Output is a review
artifact, NOT an instruction to run the generic uploader on a published collection.
"""
import argparse
import copy
import json
import os
from pathlib import Path
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1] / 'collections/anand-heritage-gallery/processed'
ALBUMS = tuple(f'paper-currency-post-independence-{a}-vol-{v}' for a, v in
               ((24, 3), (26, 3), (26, 4), (26, 5), (26, 6), (26, 7)))
BASE = 'https://rwdjasxvkupweowgrrwl.supabase.co'
OVERRIDES = Path(__file__).with_name('banknote-id-overrides.json')


def load_overrides(path=OVERRIDES):
    """Explicit, evidence-documented identity decisions. Absent file => no overrides."""
    path = Path(path)
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    albums = data.get('albums', {})
    out = {}
    for name, spec in albums.items():
        items, media = {}, {}
        for entry in spec.get('item_identity', []):
            src, dst = entry['package_canonical_id'], entry['live_canonical_id']
            if not entry.get('evidence'):
                raise ValueError(f'{name}: override {src} has no evidence')
            if src in items:
                raise ValueError(f'{name}: duplicate override for {src}')
            if dst in set(items.values()):
                raise ValueError(f'{name}: two overrides claim live identity {dst}')
            items[src] = dst
        for entry in spec.get('media_reassignments', []):
            if not entry.get('evidence'):
                raise ValueError(f'{name}: media reassignment {entry["storage_path"]} has no evidence')
            if entry['storage_path'] in media:
                raise ValueError(f'{name}: duplicate media reassignment for {entry["storage_path"]}')
            media[entry['storage_path']] = (entry['from_live_canonical_id'], entry['to_live_canonical_id'])
        out[name] = {'items': items, 'media': media}
    return out


def read_env():
    p = Path(__file__).resolve().parents[1] / '.env.onboard'
    values = {}
    if p.exists():
        for line in p.read_text().splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                k, v = line.split('=', 1)
                values[k.strip()] = v.strip().strip('"\'')
    return values


def fetch_live(packages):
    env = read_env()
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or env.get('SUPABASE_SERVICE_ROLE_KEY')
    if not key:
        raise ValueError('SUPABASE_SERVICE_ROLE_KEY required for read-only fetch')
    base = (os.environ.get('SUPABASE_URL') or BASE).rstrip('/') + '/rest/v1/'

    def get(table, **query):
        rows = []
        order = query.pop('order', 'id.asc')
        query.pop('limit', None)
        for offset in range(0, 100000, 500):
            page_query = dict(query, order=order, limit='500', offset=str(offset))
            url = base + table + '?' + urllib.parse.urlencode(page_query)
            req = urllib.request.Request(url, headers={'apikey': key, 'Authorization': 'Bearer ' + key})
            with urllib.request.urlopen(req, timeout=90) as response:
                page = json.load(response)
            if not isinstance(page, list):
                raise ValueError(f'{table}: expected row array')
            rows.extend(page)
            if len(page) < 500:
                index_unique(rows, lambda r: r['id'], table)
                return rows
        raise ValueError(f'{table}: pagination safety bound reached')

    result = {}
    for name, pkg in packages.items():
        collections = get('collections', select='id,canonical_id,slug,status', slug='eq.' + name)
        if len(collections) != 1 or collections[0]['id'] != pkg['collection']['id']:
            raise ValueError(f'{name}: collection absent or ID mismatch; stop and review')
        cid = collections[0]['id']
        items = get('items', select='id,canonical_id,slug,collection_id,conceptual_item_id,source_reference,primary_image_path,title',
                    collection_id='eq.' + cid, limit='1000')
        concepts = get('conceptual_items', select='id,canonical_id,slug,collection_id',
                       collection_id='eq.' + cid, limit='1000')
        if len(items) >= 1000 or len(concepts) >= 1000:
            raise ValueError(f'{name}: pagination limit reached; refusing incomplete live data')
        media, relations = [], []
        for start in range(0, len(items), 80):
            ids = 'in.(' + ','.join(r['id'] for r in items[start:start + 80]) + ')'
            media.extend(get('media_assets', select='id,target_kind,target_id,storage_path,asset_role',
                             target_kind='eq.item', target_id=ids, limit='1000'))
            relations.extend(get('record_relations', select='id,source_kind,source_id,related_kind,related_id,relation_type',
                                 source_kind='eq.item', source_id=ids, limit='1000'))
        index_unique(media, lambda r: r['id'], name + ' media')
        index_unique(relations, lambda r: r['id'], name + ' relations')
        result[name] = {'collection': collections, 'items': items, 'conceptual_items': concepts,
                        'media_assets': media, 'record_relations': relations}
    return result


def index_unique(rows, key, label):
    out = {}
    for row in rows:
        k = key(row)
        if k in out:
            raise ValueError(f'duplicate {label}: {k}')
        out[k] = row
    return out


def relation_key(row):
    return tuple(row[k] for k in ('source_kind', 'source_id', 'related_kind', 'related_id', 'relation_type'))


def reconcile(pkg, live, overrides=None):
    """Return candidate package and audit. Any ambiguity blocks candidate release."""
    name = pkg['collection']['slug']
    if len(live['collection']) != 1 or live['collection'][0]['id'] != pkg['collection']['id']:
        raise ValueError(f'{name}: collection identity mismatch')
    album_overrides = (overrides or {}).get(name, {'items': {}, 'media': {}})
    item_overrides = album_overrides.get('items', {})
    media_overrides = album_overrides.get('media', {})
    result = copy.deepcopy(pkg)
    audit = {'album': name, 'item_remaps': [], 'new_items': [], 'old_items_preserved': [],
             'new_concepts': [], 'old_concepts_preserved': [], 'blockers': [], 'media_reused': 0,
             'media_added': 0, 'relations_reused': 0, 'relations_added': 0,
             'overridden_items': [], 'media_reassigned': []}
    old_items = index_unique(live['items'], lambda x: x['canonical_id'], 'live item canonical')
    old_by_id = index_unique(live['items'], lambda x: x['id'], 'live item ID')
    old_concepts = index_unique(live['conceptual_items'], lambda x: x['canonical_id'], 'live concept canonical')
    old_concept_slugs = index_unique(live['conceptual_items'], lambda x: x['slug'], 'live concept slug')
    media_by_path = {}
    for m in live['media_assets']:
        media_by_path.setdefault(m['storage_path'], []).append(m)
    local_media = {}
    for m in pkg['media_assets']:
        local_media.setdefault(m['target_id'], []).append(m)
    mapped = {}
    used_live = set()
    for item in result['items']:
        original = item['id']
        exact = old_items.get(item['canonical_id'])
        paths = [m['storage_path'] for m in local_media.get(original, [])]
        owners = {m['target_id'] for p in paths for m in media_by_path.get(p, [])}
        if exact:
            if exact['id'] != original:
                audit['blockers'].append(f'{item["canonical_id"]}: same canonical ID has different live UUID')
            target = exact
        elif item['canonical_id'] in item_overrides:
            # Explicit, evidence-documented identity from banknote-id-overrides.json.
            wanted = item_overrides[item['canonical_id']]
            forced = old_items.get(wanted)
            if forced is None:
                audit['blockers'].append(f'{item["canonical_id"]}: override target {wanted} is not a live row')
                audit['new_items'].append(item['canonical_id'])
                continue
            if wanted in {i['canonical_id'] for i in pkg['items']}:
                audit['blockers'].append(f'{item["canonical_id"]}: override target {wanted} is also a package canonical ID')
                audit['new_items'].append(item['canonical_id'])
                continue
            target = forced
            audit['overridden_items'].append({'from_canonical': item['canonical_id'], 'to_canonical': wanted})
            audit['item_remaps'].append({'from_id': original, 'to_id': target['id'],
                                         'from_canonical': item['canonical_id'],
                                         'to_canonical': target['canonical_id'],
                                         'source': 'override'})
            item['canonical_id'] = target['canonical_id']
            item['slug'] = target['slug']
        else:
            # An unmatched front may be the same physical note as the live back.
            # Require exactly one unmatched live row, anchored by an actual image path
            # AND a source crop shared with the rebuilt item's sourceViews.
            candidates = [old_by_id[oid] for oid in owners if oid in old_by_id and
                          old_by_id[oid]['canonical_id'] not in {i['canonical_id'] for i in pkg['items']}]
            matches = [x for x in candidates if set(x.get('source_reference', '').split(', ')) &
                       set(item.get('attributes', {}).get('sourceViews', []))]
            if not owners and not any(set(x.get('source_reference', '').split(', ')) &
                                      set(item.get('attributes', {}).get('sourceViews', [])) for x in live['items']):
                audit['new_items'].append(item['canonical_id'])
                continue
            if len(matches) != 1:
                audit['blockers'].append(f'{item["canonical_id"]}: expected one unmatched live identity via image and source crop; got {len(matches)}')
                audit['new_items'].append(item['canonical_id'])
                continue
            target = matches[0]
            audit['item_remaps'].append({'from_id': original, 'to_id': target['id'],
                                          'from_canonical': item['canonical_id'],
                                          'to_canonical': target['canonical_id']})
            item['canonical_id'] = target['canonical_id']
            item['slug'] = target['slug']
        if target['id'] in used_live:
            audit['blockers'].append(f'{item["canonical_id"]}: live item mapped twice')
        used_live.add(target['id'])
        mapped[original] = target['id']
        item['id'] = target['id']
    audit['old_items_preserved'] = sorted(set(old_by_id) - used_live)
    if len({x['id'] for x in result['items']}) != len(result['items']):
        audit['blockers'].append('duplicate item IDs in candidate')
    if len({x['canonical_id'] for x in result['items']}) != len(result['items']):
        audit['blockers'].append('duplicate canonical IDs in candidate')
    for concept in result['conceptual_items']:
        old = old_concepts.get(concept['canonical_id'])
        if old:
            if old['id'] != concept['id']:
                audit['blockers'].append(f'concept ID drift: {concept["canonical_id"]}')
        else:
            audit['new_concepts'].append(concept['canonical_id'])
            if concept['slug'] in old_concept_slugs:
                audit['blockers'].append(f'new concept slug belongs to old concept: {concept["slug"]}')
    audit['old_concepts_preserved'] = sorted(set(x['id'] for x in live['conceptual_items']) -
                                           set(x['id'] for x in result['conceptual_items']))
    for item in result['items']:
        if item['conceptual_item_id'] and item['conceptual_item_id'] not in {c['id'] for c in result['conceptual_items']}:
            audit['blockers'].append(f'{item["id"]}: missing conceptual item')
    for key in ('numismatic_item_profiles', 'banknote_item_profiles'):
        for row in result[key]:
            row['item_id'] = mapped.get(row['item_id'], row['item_id'])
    reassigned_media_ids = set()
    for row in result['media_assets']:
        row['target_id'] = mapped.get(row['target_id'], row['target_id'])
        owners = media_by_path.get(row['storage_path'], [])
        foreign = [x for x in owners if x['target_id'] != row['target_id']]
        if foreign:
            declared = media_overrides.get(row['storage_path'])
            from_row = old_items.get(declared[0]) if declared is not None else None
            to_row = old_items.get(declared[1]) if declared is not None else None
            approved = (declared is not None and from_row is not None and to_row is not None and
                        to_row['id'] == row['target_id'] and len(owners) == len(foreign) == 1 and
                        foreign[0]['target_id'] == from_row['id'])
            if not approved:
                audit['blockers'].append(f'media owned by a different live item: {row["storage_path"]}')
            else:
                assert from_row is not None and to_row is not None
                # Retarget the existing live media row instead of inserting a duplicate path.
                row['id'] = foreign[0]['id']
                reassigned_media_ids.add(row['id'])
                audit['media_reassigned'].append({'storage_path': row['storage_path'],
                                                  'from_canonical': from_row['canonical_id'],
                                                  'to_canonical': to_row['canonical_id'],
                                                  'media_id': row['id']})
                audit['media_reused'] += 1
                continue
        same = [x for x in owners if x['target_id'] == row['target_id']]
        if len(same) > 1:
            audit['blockers'].append(f'duplicate live media for path: {row["storage_path"]}')
        elif same:
            row['id'] = same[0]['id']
            audit['media_reused'] += 1
        else:
            audit['media_added'] += 1
    live_media_ids = {m['id']: m for m in live['media_assets']}
    for row in result['media_assets']:
        old = live_media_ids.get(row['id'])
        if row['id'] in reassigned_media_ids:
            if old is None or old['storage_path'] != row['storage_path']:
                audit['blockers'].append(f'reassigned media UUID does not match its live path: {row["id"]}')
            continue
        if old and (old['target_id'], old['storage_path']) != (row['target_id'], row['storage_path']):
            audit['blockers'].append(f'media UUID belongs to another live path: {row["id"]}')
    live_rel = index_unique(live['record_relations'], relation_key, 'live relation')
    live_rel_ids = {r['id']: r for r in live['record_relations']}
    for row in result['record_relations']:
        if row['source_kind'] == 'item':
            row['source_id'] = mapped.get(row['source_id'], row['source_id'])
        if row['related_kind'] == 'item':
            row['related_id'] = mapped.get(row['related_id'], row['related_id'])
        same = live_rel.get(relation_key(row))
        if same:
            row['id'] = same['id']
            audit['relations_reused'] += 1
        else:
            audit['relations_added'] += 1
        old = live_rel_ids.get(row['id'])
        if old and relation_key(old) != relation_key(row):
            audit['blockers'].append(f'relation UUID belongs to another live triple: {row["id"]}')
    for table in ('media_assets', 'record_relations'):
        if len({x['id'] for x in result[table]}) != len(result[table]):
            audit['blockers'].append(f'duplicate {table} IDs in candidate')
    # Existing links may reference unmapped old rows: never delete them.
    result['live_writes'] = False
    result['reconciliation'] = {'read_only_plan': True, 'do_not_use_generic_uploader': True}
    return result, audit


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    source = ap.add_mutually_exclusive_group(required=True)
    source.add_argument('--snapshot', type=Path, help='read-only live JSON keyed by album slug')
    source.add_argument('--fetch-live', action='store_true', help='GET only via .env.onboard')
    ap.add_argument('--out', type=Path, required=True, help='directory for audit and safe candidate packages')
    ap.add_argument('--overrides', type=Path, default=OVERRIDES,
                    help='evidence-documented identity decisions (default scripts/banknote-id-overrides.json)')
    args = ap.parse_args()
    packages = {name: json.loads((ROOT / name / 'onboard/package.json').read_text()) for name in ALBUMS}
    overrides = load_overrides(args.overrides)
    unknown = set(overrides) - set(ALBUMS)
    if unknown:
        raise ValueError(f'overrides name albums outside scope: {sorted(unknown)}')
    live = fetch_live(packages) if args.fetch_live else json.loads(args.snapshot.read_text())
    if set(live) != set(ALBUMS):
        raise ValueError('snapshot must contain exactly the six scoped live albums')
    args.out.mkdir(parents=True, exist_ok=True)
    summary = {}
    for name in ALBUMS:
        candidate, audit = reconcile(packages[name], live[name], overrides)
        summary[name] = audit
        candidate_path = args.out / f'{name}.candidate.json'
        if audit['blockers']:
            candidate_path.unlink(missing_ok=True)  # Never leave a stale apparently-safe plan.
        else:
            candidate_path.write_text(json.dumps(candidate, indent=2, ensure_ascii=False) + '\n')
    (args.out / 'audit.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    for name, audit in summary.items():
        print(f'{name}: remap={len(audit["item_remaps"])} new={len(audit["new_items"])} '
              f'old_preserved={len(audit["old_items_preserved"])} '
              f'media_reused={audit["media_reused"]} media_added={audit["media_added"]} '
              f'relations_reused={audit["relations_reused"]} blockers={len(audit["blockers"])}')
    print('READ ONLY: audits/candidates are local review artifacts; no live writes or deletions')
    return 2 if any(a['blockers'] for a in summary.values()) else 0


if __name__ == '__main__':
    raise SystemExit(main())
