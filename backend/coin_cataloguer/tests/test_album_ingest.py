import json
from pathlib import Path

from coin_cataloguer.album_ingest import (
    AlbumIngestConfig,
    audit_collection_items,
    build_sequential_page_plan,
    default_existing_data_files_for_root,
    derive_collection_metadata,
    group_catalogue_items_by_source_page,
    merge_album_files_into_canonical,
    merge_catalogue_items,
    parse_price_range_inr,
    parse_skip_pages,
    resolve_source_album_dir,
    scan_coin_bearing_pages,
    write_enriched_snapshot,
)
from coin_cataloguer.regular_ingest import parse_args


def test_parse_price_range_inr_handles_ranges_single_values_and_absent_sentinels():
    assert parse_price_range_inr("₹20 - 100") == (20.0, 100.0)
    assert parse_price_range_inr("1 - 5 INR") == (1.0, 5.0)
    assert parse_price_range_inr("250") == (250.0, 250.0)
    assert parse_price_range_inr("N/A") == (None, None)
    assert parse_price_range_inr("0") == (None, None)


def test_audit_collection_items_counts_missing_metadata_and_worth():
    audit = audit_collection_items(
        [
            {
                "title": "1 Pice",
                "materials": ["Bronze"],
                "metadata": {
                    "estimated_price_inr": "20 - 100",
                    "ruler_or_issuer": "Government of India",
                    "mint_or_place": "Bombay",
                    "denomination": "1 Pice",
                    "material": "Bronze",
                },
            },
            {
                "title": "Item on Page 2",
                "materials": [],
                "metadata": {},
            },
        ]
    )

    assert audit["itemCount"] == 2
    assert audit["pricedCount"] == 1
    assert audit["missingPrice"] == 1
    assert audit["missingRulerOrIssuer"] == 1
    assert audit["missingMintOrPlace"] == 1
    assert audit["missingDenomination"] == 1
    assert audit["missingMaterial"] == 1
    assert audit["placeholderTitleCount"] == 1
    assert audit["worthMin"] == 20
    assert audit["worthMax"] == 100
    assert audit["worthMidpoint"] == 60


def test_build_sequential_page_plan_skips_empty_pages_and_pairs_coin_pages():
    plan = build_sequential_page_plan(
        [
            {"pageNumber": 1, "coinCount": 0, "imagePath": "/album/page-1.png"},
            {"pageNumber": 2, "coinCount": 4, "imagePath": "/album/page-2.png"},
            {"pageNumber": 3, "coinCount": 0, "imagePath": "/album/page-3.png"},
            {"pageNumber": 4, "coinCount": 4, "imagePath": "/album/page-4.png"},
            {"pageNumber": 5, "coinCount": 3, "imagePath": "/album/page-5.png"},
        ]
    )

    assert plan["skippedPages"] == [1, 3]
    assert plan["pairs"] == [(2, 4)]
    assert plan["singlePages"] == [5]


def test_resolve_source_album_dir_joins_images_root_and_source_batch():
    config = AlbumIngestConfig(collection="regular", source_batch="regular-2-2")

    resolved = resolve_source_album_dir("/repo/temp/backend/data", config)

    assert str(resolved).endswith("temp/backend/data/regular-2-2")


def test_regular_parse_args_defaults_to_regular_collection_and_regular_2_2_source():
    args = parse_args(
        [
            "--images-root",
            "/repo/temp/backend/data",
            "--output-root",
            "/repo/temp/output/regular",
            "--audit-only",
        ]
    )

    assert args.collection == "regular"
    assert args.source_batch == "regular-2-2"
    assert args.audit_only is True


def test_merge_catalogue_items_preserves_existing_and_appends_new_with_source_batch():
    merged = merge_catalogue_items(
        [{"id": "coin-1", "title": "Existing"}],
        [{"title": "New", "metadata": {"source_batch": "regular-2-2"}}],
        collection="regular",
        source_batch="regular-2-2",
    )

    assert [item["id"] for item in merged] == ["coin-1", "regular-2-2-coin-1"]
    assert merged[1]["metadata"]["source_batch"] == "regular-2-2"


def test_group_catalogue_items_by_source_page_uses_source_pages_label():
    groups = group_catalogue_items_by_source_page(
        [
            {"title": "A", "source_pages": [4, 5]},
            {"title": "B", "source_pages": [4, 5]},
            {"title": "C", "source_pages": [6]},
        ]
    )

    assert list(groups.keys()) == ["page-4-5", "page-6"]
    assert [item["title"] for item in groups["page-4-5"]] == ["A", "B"]
    assert [item["title"] for item in groups["page-6"]] == ["C"]


def test_default_existing_data_files_prefers_canonical_collection_file(tmp_path):
    data_root = tmp_path / "data"
    data_root.mkdir()
    canonical = data_root / "regular.json"
    fallback = data_root / "regular-1-1.json"
    canonical.write_text('{"items": []}', encoding="utf-8")
    fallback.write_text('{"items": []}', encoding="utf-8")

    assert default_existing_data_files_for_root("regular", data_root) == (str(canonical),)


def test_default_existing_data_files_falls_back_only_to_first_album_file(tmp_path):
    data_root = tmp_path / "data"
    data_root.mkdir()
    first_album = data_root / "regular-1-1.json"
    second_album = data_root / "regular-2-2.json"
    first_album.write_text('{"items": []}', encoding="utf-8")
    second_album.write_text('{"items": []}', encoding="utf-8")

    assert default_existing_data_files_for_root("regular", data_root) == (str(first_album),)


def test_parse_skip_pages_handles_comma_list_and_blank():
    assert parse_skip_pages("1,51") == (1, 51)
    assert parse_skip_pages(" 2 , 3 , 7 ") == (2, 3, 7)
    assert parse_skip_pages("") == ()
    assert parse_skip_pages(None) == ()


def test_regular_parse_args_accepts_skip_pages_flag():
    args = parse_args(
        [
            "--images-root",
            "/repo/temp/backend/data",
            "--output-root",
            "/repo/temp/output/regular",
            "--skip-pages",
            "1,51",
            "--dry-run",
        ]
    )

    assert args.skip_pages == "1,51"


def test_derive_collection_metadata_extracts_period_culture_and_description():
    items = [
        {"period": "1968", "metadata": {"ruler_or_issuer": "Republic of India"}},
        {"period": "1950", "metadata": {"ruler_or_issuer": "Republic of India"}},
        {"period": "2010", "metadata": {"ruler_or_issuer": "Republic of India"}},
    ]

    metadata = derive_collection_metadata(items, slug="regular")

    assert metadata["culture"] == "Republic of India"
    assert metadata["periodLabel"] == "1950 - 2010"
    assert metadata["displayName"] == "Regular"
    assert "Republic of India" in metadata["description"]


def test_derive_collection_metadata_handles_mixed_authorities_and_year_text():
    items = [
        {"period": "1605-1627 AD", "metadata": {"ruler_or_issuer": "Akbar"}},
        {"period": "c. 1600", "metadata": {"ruler_or_issuer": "Jahangir"}},
        {"period": "1707", "metadata": {"ruler_or_issuer": "Akbar"}},  # majority
    ]

    metadata = derive_collection_metadata(items, slug="mughals")

    assert metadata["culture"] == "Akbar"
    assert "1600" in metadata["periodLabel"]
    assert "1707" in metadata["periodLabel"]


def test_derive_collection_metadata_ignores_hijri_ah_year_offsets():
    # An item period like "1894 AD (corresponding to AH 1311/1312)" must NOT
    # leak the AH 1311 number into the collection's AD period range.
    items = [
        {
            "period": "1894 AD (corresponding to AH 1311/1312)",
            "metadata": {"ruler_or_issuer": "Mir Mahbub Ali Khan"},
        },
        {"period": "1950", "metadata": {"ruler_or_issuer": "Republic of India"}},
        {"period": "2010", "metadata": {"ruler_or_issuer": "Republic of India"}},
    ]

    metadata = derive_collection_metadata(items, slug="regular")

    assert metadata["periodLabel"] == "1894 - 2010"


def test_derive_collection_metadata_falls_back_when_items_lack_period_or_authority():
    items = [{"period": "", "metadata": {}}]

    metadata = derive_collection_metadata(items, slug="regular")

    assert metadata["culture"] == ""
    assert metadata["periodLabel"] == ""
    assert metadata["displayName"] == "Regular"


def test_merge_album_files_into_canonical_skips_placeholder_stub_items(tmp_path):
    data_root = tmp_path / "data"
    data_root.mkdir()

    # Real items already in the canonical file
    (data_root / "regular.json").write_text(
        json.dumps(
            {
                "album_title": "Regular",
                "items": [
                    {
                        "id": "real-1",
                        "title": "20 Paise - Republic of India",
                        "period": "1968",
                        "image": "gs://bucket/images/regular/page-4-5/coin_1.png",
                        "metadata": {
                            "ruler_or_issuer": "Republic of India",
                            "estimated_price_inr": "10 - 50",
                        },
                    }
                ],
            }
        )
    )

    # Album-specific file containing only "Item on Page N" placeholder stubs
    # left over from a partial earlier run — must be filtered out.
    (data_root / "regular-2-2.json").write_text(
        json.dumps(
            {
                "album_title": "Regular 2 2",
                "items": [
                    {
                        "id": "page-1",
                        "title": "Item on Page 1",
                        "period": "Unknown Period",
                        "image": "gs://bucket/images/regular-2-2/page-1.png",
                        "metadata": None,
                    },
                    {
                        "id": "page-10",
                        "title": "Item on Page 10",
                        "period": "Unknown Period",
                        "image": "gs://bucket/images/regular-2-2/page-10.png",
                        "metadata": None,
                    },
                ],
            }
        )
    )

    canonical = data_root / "regular.json"
    summary = merge_album_files_into_canonical(
        canonical_path=canonical,
        album_files=[data_root / "regular-2-2.json"],
        album_title="Regular",
    )

    payload = json.loads(canonical.read_text(encoding="utf-8"))
    assert summary["itemCount"] == 1
    # ids are renumbered to coin-1..coin-N during merge so we never carry
    # duplicates between album sources.
    assert [item["id"] for item in payload["items"]] == ["coin-1"]
    assert payload["items"][0]["title"] == "20 Paise - Republic of India"


def test_merge_album_files_into_canonical_dedupes_by_image_and_preserves_order(tmp_path):
    data_root = tmp_path / "data"
    data_root.mkdir()

    (data_root / "regular-1-1.json").write_text(
        json.dumps(
            {
                "album_title": "Regular 1 1",
                "items": [
                    {
                        "id": "old-1",
                        "title": "Old item 1",
                        "image": "gs://bucket/images/regular/old/coin_1.png",
                    },
                    {
                        "id": "old-2",
                        "title": "Old item 2",
                        "image": "gs://bucket/images/regular/old/coin_2.png",
                    },
                ],
            }
        )
    )
    (data_root / "regular-2-2.json").write_text(
        json.dumps(
            {
                "album_title": "Regular 2 2",
                "items": [
                    {
                        "id": "new-1",
                        "title": "New item 1",
                        "image": "gs://bucket/images/regular/page-4-5/coin_1.png",
                    },
                    # duplicate of old-1 by image — should not be added twice
                    {
                        "id": "dup-1",
                        "title": "Duplicate",
                        "image": "gs://bucket/images/regular/old/coin_1.png",
                    },
                ],
            }
        )
    )

    canonical = data_root / "regular.json"
    merged = merge_album_files_into_canonical(
        canonical_path=canonical,
        album_files=[data_root / "regular-1-1.json", data_root / "regular-2-2.json"],
        album_title="Regular",
    )

    assert canonical.is_file()
    payload = json.loads(canonical.read_text(encoding="utf-8"))
    assert payload["album_title"] == "Regular"
    # ids are reassigned coin-1..coin-N during merge so two album sources
    # never collide; the original titles confirm order preservation.
    assert [item["id"] for item in payload["items"]] == ["coin-1", "coin-2", "coin-3"]
    assert [item["title"] for item in payload["items"]] == [
        "Old item 1",
        "Old item 2",
        "New item 1",
    ]
    assert merged["itemCount"] == 3


def test_write_enriched_snapshot_writes_collection_block_with_culture_and_period(tmp_path):
    snapshot_path = tmp_path / "regular.json"
    items = [
        {
            "id": "coin-1",
            "title": "20 Paise - Republic of India",
            "period": "1968",
            "image": "gs://bucket/images/regular/page-4-5/coin_1.png",
            "metadata": {
                "ruler_or_issuer": "Republic of India",
                "estimated_price_inr": "10 - 50",
            },
        },
        {
            "id": "coin-2",
            "title": "50 Paise - Republic of India",
            "period": "1985",
            "image": "gs://bucket/images/regular/page-7-8/coin_1.png",
            "metadata": {
                "ruler_or_issuer": "Republic of India",
                "estimated_price_inr": "30 - 80",
            },
        },
    ]

    written = write_enriched_snapshot(
        snapshot_path=snapshot_path,
        slug="regular",
        items=items,
        album_title="Regular",
    )

    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))
    assert payload["collection"]["slug"] == "regular"
    assert payload["collection"]["displayName"] == "Regular"
    assert payload["collection"]["culture"] == "Republic of India"
    assert payload["collection"]["periodLabel"] == "1968 - 1985"
    assert payload["collection"]["heroImage"].startswith("gs://")
    assert payload["source"] == "paired-output"
    assert len(payload["items"]) == 2
    assert written["periodLabel"] == "1968 - 1985"


def test_scan_coin_bearing_pages_skips_listed_pages_without_invoking_segmenter(
    tmp_path, monkeypatch
):
    album_dir = tmp_path / "regular-2-2"
    album_dir.mkdir()
    for page_number in (1, 2, 3):
        (album_dir / f"page-{page_number}.png").write_bytes(b"fake-png")

    output_root = tmp_path / "output"
    output_root.mkdir()

    segmenter_calls = []

    def fake_load_segmented_page(image_path, output_dir):
        segmenter_calls.append(image_path)
        return [{"index": 1, "path": str(Path(output_dir) / "coin_1.png")}]

    monkeypatch.setattr(
        "coin_cataloguer.album_ingest._load_segmented_page",
        fake_load_segmented_page,
    )

    records = scan_coin_bearing_pages(album_dir, output_root, skip_pages=(1, 3))

    skipped = {record["pageNumber"]: record for record in records if record["status"] == "skipped"}
    completed = {record["pageNumber"]: record for record in records if record["status"] == "completed"}

    assert set(skipped.keys()) == {1, 3}
    assert set(completed.keys()) == {2}
    # Only page 2 should have been segmented; pages 1 and 3 are operator-skipped.
    assert len(segmenter_calls) == 1
    assert segmenter_calls[0].endswith("page-2.png")
