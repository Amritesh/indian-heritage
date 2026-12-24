"""Offline tests: python3 -m unittest discover -s scripts -p 'test_reconcile_banknote_ids.py'"""
import copy
import importlib.util
import json
import tempfile
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('reconcile_banknote_ids', Path(__file__).with_name('reconcile-banknote-ids.py'))
assert spec is not None and spec.loader is not None
reconcile = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reconcile)


def sample():
    old = {'id': 'old-id', 'canonical_id': 'old-canonical', 'slug': 'old-slug',
           'source_reference': 'page_002_crop_1', 'collection_id': 'collection'}
    new = {'id': 'new-id', 'canonical_id': 'new-canonical', 'slug': 'new-slug',
           'attributes': {'sourceViews': ['page_001_crop_1', 'page_002_crop_1']},
           'conceptual_item_id': 'concept', 'source_reference': 'page_001_crop_1, page_002_crop_1'}
    pkg = {'collection': {'id': 'collection', 'slug': 'test'}, 'items': [new],
           'conceptual_items': [{'id': 'concept', 'canonical_id': 'concept-canonical', 'slug': 'concept-slug'}],
           'numismatic_item_profiles': [{'item_id': 'new-id'}],
           'banknote_item_profiles': [{'item_id': 'new-id'}],
           'media_assets': [
               {'id': 'new-front-media', 'target_id': 'new-id', 'storage_path': 'front'},
               {'id': 'new-back-media', 'target_id': 'new-id', 'storage_path': 'back'}],
           'record_relations': [{'id': 'new-relation', 'source_kind': 'item', 'source_id': 'new-id',
                                 'related_kind': 'conceptual_item', 'related_id': 'concept',
                                 'relation_type': 'instance_of'}]}
    live = {'collection': [{'id': 'collection'}], 'items': [old], 'conceptual_items': [],
            'media_assets': [{'id': 'old-back-media', 'target_id': 'old-id', 'storage_path': 'back'}],
            'record_relations': [{'id': 'old-relation', 'source_kind': 'item', 'source_id': 'old-id',
                                  'related_kind': 'conceptual_item', 'related_id': 'concept',
                                  'relation_type': 'instance_of'}]}
    return pkg, live


class ReconciliationTests(unittest.TestCase):
    def test_remap_reuses_live_item_media_relation_and_preserves_source(self):
        pkg, live = sample()
        original = copy.deepcopy(pkg)
        candidate, audit = reconcile.reconcile(pkg, live)
        self.assertEqual(pkg, original)
        self.assertFalse(audit['blockers'])
        self.assertEqual(len(audit['item_remaps']), 1)
        self.assertEqual((candidate['items'][0]['id'], candidate['items'][0]['canonical_id'],
                          candidate['items'][0]['slug']), ('old-id', 'old-canonical', 'old-slug'))
        self.assertEqual(candidate['numismatic_item_profiles'][0]['item_id'], 'old-id')
        self.assertEqual(candidate['banknote_item_profiles'][0]['item_id'], 'old-id')
        self.assertEqual([m['target_id'] for m in candidate['media_assets']], ['old-id', 'old-id'])
        self.assertEqual(candidate['media_assets'][1]['id'], 'old-back-media')
        self.assertEqual(candidate['record_relations'][0]['id'], 'old-relation')
        self.assertEqual((audit['media_added'], audit['media_reused'], audit['relations_reused']), (1, 1, 1))
        self.assertFalse(candidate['live_writes'])

    def test_item_to_item_relation_remaps_both_endpoints(self):
        pkg, live = sample()
        pkg['record_relations'].append({'id': 'new-similar', 'source_kind': 'item',
                                        'source_id': 'new-id', 'related_kind': 'item',
                                        'related_id': 'new-id', 'relation_type': 'similar'})
        candidate, audit = reconcile.reconcile(pkg, live)
        self.assertFalse(audit['blockers'])
        self.assertEqual((candidate['record_relations'][1]['source_id'],
                          candidate['record_relations'][1]['related_id']), ('old-id', 'old-id'))

    def test_new_crop_is_not_confused_with_old_row(self):
        pkg, live = sample()
        live['items'] = []
        live['media_assets'] = []
        live['record_relations'] = []
        candidate, audit = reconcile.reconcile(pkg, live)
        self.assertFalse(audit['blockers'])
        self.assertEqual(audit['new_items'], ['new-canonical'])
        self.assertEqual(candidate['items'][0]['id'], 'new-id')

    def test_shared_image_owned_by_two_old_rows_blocks(self):
        pkg, live = sample()
        live['items'].append({'id': 'other-id', 'canonical_id': 'other-canonical', 'slug': 'other-slug',
                              'source_reference': 'page_001_crop_1'})
        live['media_assets'].append({'id': 'other-front', 'target_id': 'other-id', 'storage_path': 'front'})
        _, audit = reconcile.reconcile(pkg, live)
        self.assertTrue(any('expected one unmatched live identity' in x for x in audit['blockers']))
        self.assertTrue(any('different live item' in x for x in audit['blockers']))

    def test_existing_canonical_with_different_uuid_blocks(self):
        pkg, live = sample()
        pkg['items'][0]['canonical_id'] = 'old-canonical'
        _, audit = reconcile.reconcile(pkg, live)
        self.assertTrue(any('different live UUID' in x for x in audit['blockers']))

    def test_concept_slug_collision_blocks(self):
        pkg, live = sample()
        live['conceptual_items'].append({'id': 'other-concept', 'canonical_id': 'other-canonical',
                                         'slug': 'concept-slug'})
        _, audit = reconcile.reconcile(pkg, live)
        self.assertTrue(any('concept slug' in x for x in audit['blockers']))

    def test_other_collection_is_rejected(self):
        pkg, live = sample()
        live['collection'][0]['id'] = 'different'
        with self.assertRaisesRegex(ValueError, 'collection identity mismatch'):
            reconcile.reconcile(pkg, live)


def ambiguous():
    """The 26-vol-3 shape: an off-by-one live row holds this note's front image while a
    second live row holds its back, so both are plausible identities for the rebuilt item."""
    pkg, live = sample()
    live['items'][0]['source_reference'] = 'page_000_crop_1, page_001_crop_1'
    live['media_assets'] = [{'id': 'old-front-media', 'target_id': 'old-id', 'storage_path': 'front'}]
    live['items'].append({'id': 'other-id', 'canonical_id': 'other-canonical', 'slug': 'other-slug',
                          'source_reference': 'page_002_crop_1', 'collection_id': 'collection'})
    live['media_assets'].append({'id': 'other-back-media', 'target_id': 'other-id', 'storage_path': 'back'})
    return pkg, live


OVERRIDE_SPEC = {'items': {'new-canonical': 'other-canonical'},
                 'media': {'front': ('old-canonical', 'other-canonical')}}


class OverrideTests(unittest.TestCase):
    def test_ambiguous_match_blocks_without_overrides(self):
        pkg, live = ambiguous()
        _, audit = reconcile.reconcile(pkg, live)
        self.assertTrue(any('expected one unmatched live identity' in x for x in audit['blockers']))

    def test_override_resolves_identity_and_retargets_declared_media(self):
        pkg, live = ambiguous()
        original = copy.deepcopy(pkg)
        candidate, audit = reconcile.reconcile(pkg, live, {'test': OVERRIDE_SPEC})
        self.assertEqual(pkg, original)
        self.assertEqual(audit['blockers'], [])
        self.assertEqual(audit['overridden_items'],
                         [{'from_canonical': 'new-canonical', 'to_canonical': 'other-canonical'}])
        self.assertEqual(candidate['items'][0]['id'], 'other-id')
        self.assertEqual(candidate['items'][0]['canonical_id'], 'other-canonical')
        self.assertEqual(candidate['numismatic_item_profiles'][0]['item_id'], 'other-id')
        front = [m for m in candidate['media_assets'] if m['storage_path'] == 'front'][0]
        # The existing live media row is retargeted, not duplicated under a new UUID.
        self.assertEqual((front['id'], front['target_id']), ('old-front-media', 'other-id'))
        self.assertEqual([r['storage_path'] for r in audit['media_reassigned']], ['front'])

    def test_override_for_another_album_is_ignored(self):
        pkg, live = ambiguous()
        _, audit = reconcile.reconcile(pkg, live, {'some-other-album': OVERRIDE_SPEC})
        self.assertTrue(any('expected one unmatched live identity' in x for x in audit['blockers']))
        self.assertEqual(audit['overridden_items'], [])

    def test_override_to_missing_live_row_blocks(self):
        pkg, live = ambiguous()
        _, audit = reconcile.reconcile(pkg, live, {'test': {'items': {'new-canonical': 'absent'}, 'media': {}}})
        self.assertTrue(any('is not a live row' in x for x in audit['blockers']))

    def test_two_package_items_overridden_onto_one_live_row_blocks(self):
        pkg, live = ambiguous()
        twin = copy.deepcopy(pkg['items'][0])
        twin.update({'id': 'twin-id', 'canonical_id': 'twin-canonical', 'slug': 'twin-slug'})
        pkg['items'].append(twin)
        spec = {'items': {'new-canonical': 'other-canonical', 'twin-canonical': 'other-canonical'}, 'media': {}}
        _, audit = reconcile.reconcile(pkg, live, {'test': spec})
        self.assertTrue(any('live item mapped twice' in x for x in audit['blockers']))

    def test_undeclared_media_owner_still_blocks(self):
        pkg, live = ambiguous()
        _, audit = reconcile.reconcile(pkg, live, {'test': {'items': OVERRIDE_SPEC['items'], 'media': {}}})
        self.assertTrue(any('media owned by a different live item: front' in x for x in audit['blockers']))

    def test_media_reassignment_with_wrong_declared_owner_blocks(self):
        pkg, live = ambiguous()
        spec = {'items': OVERRIDE_SPEC['items'], 'media': {'front': ('other-canonical', 'other-canonical')}}
        _, audit = reconcile.reconcile(pkg, live, {'test': spec})
        self.assertTrue(any('media owned by a different live item: front' in x for x in audit['blockers']))


class OverrideFileTests(unittest.TestCase):
    def write(self, data):
        path = Path(tempfile.mkdtemp()) / 'overrides.json'
        path.write_text(json.dumps(data))
        return path

    def test_missing_file_means_no_overrides(self):
        self.assertEqual(reconcile.load_overrides(Path('/nonexistent/overrides.json')), {})

    def test_entry_without_evidence_is_rejected(self):
        path = self.write({'albums': {'a': {'item_identity': [{'package_canonical_id': 'x',
                                                               'live_canonical_id': 'y'}]}}})
        with self.assertRaisesRegex(ValueError, 'no evidence'):
            reconcile.load_overrides(path)

    def test_two_entries_claiming_one_live_identity_are_rejected(self):
        path = self.write({'albums': {'a': {'item_identity': [
            {'package_canonical_id': 'x', 'live_canonical_id': 'y', 'evidence': 'e'},
            {'package_canonical_id': 'z', 'live_canonical_id': 'y', 'evidence': 'e'}]}}})
        with self.assertRaisesRegex(ValueError, 'claim live identity'):
            reconcile.load_overrides(path)

    def test_repo_override_file_parses_and_targets_only_scoped_albums(self):
        loaded = reconcile.load_overrides()
        self.assertTrue(set(loaded) <= set(reconcile.ALBUMS))
        v3 = loaded['paper-currency-post-independence-26-vol-3']
        self.assertEqual(len(v3['items']), 3)
        self.assertEqual(len(v3['media']), 3)


if __name__ == '__main__':
    unittest.main()
