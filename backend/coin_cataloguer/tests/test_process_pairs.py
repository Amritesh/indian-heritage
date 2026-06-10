import json
from pathlib import Path

from coin_cataloguer import process_pairs


def test_parse_pairs_accepts_paired_and_single_pages():
    assert process_pairs._parse_pairs("5:6,14,16:17") == [
        (5, 6),
        (14, None),
        (16, 17),
    ]


def test_parse_pairs_accepts_common_pair_separators():
    assert process_pairs._parse_pairs("16:17,19.20,21-22,24/25") == [
        (16, 17),
        (19, 20),
        (21, 22),
        (24, 25),
    ]


def test_pair_output_dir_handles_single_page():
    assert process_pairs._pair_output_dir("/tmp/album", 14, None) == "/tmp/album/paired_output/page-14"


def test_pair_output_dir_handles_page_pair():
    assert process_pairs._pair_output_dir("/tmp/album", 5, 6) == "/tmp/album/paired_output/page-05-06"


def test_load_segmented_page_returns_cached_result_when_segmentation_json_present(
    tmp_path, monkeypatch
):
    page_image = tmp_path / "page-1.png"
    page_image.write_bytes(b"fake-png")
    output_dir = tmp_path / "scan" / "page-01"
    output_dir.mkdir(parents=True)
    crop_path = output_dir / "coin_1.png"
    crop_path.write_bytes(b"fake-crop")
    cache_path = output_dir / "segmentation.json"
    cache_path.write_text(
        json.dumps(
            {
                "source_image": str(page_image.resolve()),
                "coins": [
                    {
                        "index": 1,
                        "path": str(crop_path),
                        "label": "cached holder",
                        "bbox": {"x": 0, "y": 0, "width": 10, "height": 10},
                    }
                ],
            }
        )
    )

    def fail_if_called(*args, **kwargs):
        raise AssertionError("Segmentation tool was invoked despite a valid cache")

    monkeypatch.setattr(
        "coin_cataloguer.process_pairs.create_segment_tool", fail_if_called
    )

    coins = process_pairs._load_segmented_page(str(page_image), str(output_dir))

    assert len(coins) == 1
    assert coins[0]["label"] == "cached holder"


def test_load_segmented_page_writes_cache_after_fresh_segmentation(tmp_path, monkeypatch):
    page_image = tmp_path / "page-2.png"
    page_image.write_bytes(b"fake-png")
    output_dir = tmp_path / "scan" / "page-02"
    output_dir.mkdir(parents=True)
    crop_path = output_dir / "coin_1.png"
    crop_path.write_bytes(b"fake-crop")

    class FakeTool:
        @staticmethod
        def run(image_path):
            return json.dumps(
                {
                    "total_coins_detected": 1,
                    "output_directory": str(output_dir),
                    "coins": [
                        {
                            "index": 1,
                            "path": str(crop_path),
                            "label": "fresh",
                            "bbox": {"x": 0, "y": 0, "width": 10, "height": 10},
                        }
                    ],
                }
            )

    monkeypatch.setattr(
        "coin_cataloguer.process_pairs.create_segment_tool",
        lambda output_dir: FakeTool,
    )

    coins = process_pairs._load_segmented_page(str(page_image), str(output_dir))

    cache_path = output_dir / "segmentation.json"
    assert cache_path.is_file()
    cached = json.loads(cache_path.read_text(encoding="utf-8"))
    assert cached["source_image"] == str(page_image.resolve())
    assert len(cached["coins"]) == 1
    assert coins[0]["label"] == "fresh"


def test_load_segmented_page_invalidates_cache_when_crop_missing(tmp_path, monkeypatch):
    page_image = tmp_path / "page-3.png"
    page_image.write_bytes(b"fake-png")
    output_dir = tmp_path / "scan" / "page-03"
    output_dir.mkdir(parents=True)
    cache_path = output_dir / "segmentation.json"
    cache_path.write_text(
        json.dumps(
            {
                "source_image": str(page_image.resolve()),
                "coins": [
                    {
                        "index": 1,
                        "path": str(output_dir / "missing.png"),
                        "label": "stale",
                        "bbox": {"x": 0, "y": 0, "width": 10, "height": 10},
                    }
                ],
            }
        )
    )

    fresh_crop = output_dir / "coin_1.png"
    fresh_crop.write_bytes(b"fake-crop")

    class FakeTool:
        @staticmethod
        def run(image_path):
            return json.dumps(
                {
                    "coins": [
                        {
                            "index": 1,
                            "path": str(fresh_crop),
                            "label": "fresh-after-invalidation",
                            "bbox": {"x": 0, "y": 0, "width": 10, "height": 10},
                        }
                    ]
                }
            )

    monkeypatch.setattr(
        "coin_cataloguer.process_pairs.create_segment_tool",
        lambda output_dir: FakeTool,
    )

    coins = process_pairs._load_segmented_page(str(page_image), str(output_dir))

    assert coins[0]["label"] == "fresh-after-invalidation"


def test_analyze_paired_coins_accepts_override_segmentation_dirs(tmp_path, monkeypatch):
    front_image = tmp_path / "page-1.png"
    back_image = tmp_path / "page-2.png"
    front_image.write_bytes(b"front")
    back_image.write_bytes(b"back")

    front_dir_override = tmp_path / "scan" / "page-01"
    back_dir_override = tmp_path / "scan" / "page-02"
    front_dir_override.mkdir(parents=True)
    back_dir_override.mkdir(parents=True)

    seen_dirs = []

    def fake_load_segmented_page(image_path, output_dir):
        seen_dirs.append(output_dir)
        return []

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)

    process_pairs._analyze_paired_coins(
        str(front_image),
        str(back_image),
        str(tmp_path),
        reverse_back=True,
        front_segmentation_dir=str(front_dir_override),
        back_segmentation_dir=str(back_dir_override),
    )

    assert seen_dirs[0] == str(front_dir_override)
    assert seen_dirs[1] == str(back_dir_override)


def test_analyze_paired_coins_reuses_cached_catalogue_when_crops_present(tmp_path, monkeypatch):
    """When pair_dir/catalogue.json already covers every stitched pair and
    every referenced crop file still exists, do not call the Gemini analyzer."""
    front_image = tmp_path / "page-1.png"
    back_image = tmp_path / "page-2.png"
    front_image.write_bytes(b"front")
    back_image.write_bytes(b"back")

    pair_dir = tmp_path / "paired_output" / "page-01-02"
    pair_dir.mkdir(parents=True)
    front_crop = pair_dir / "front" / "coin_1.png"
    back_crop = pair_dir / "back" / "coin_1.png"
    front_crop.parent.mkdir(parents=True)
    back_crop.parent.mkdir(parents=True)
    front_crop.write_bytes(b"front-crop")
    back_crop.write_bytes(b"back-crop")
    combined_dir = pair_dir / "combined"
    combined_dir.mkdir()
    combined_crop = combined_dir / "coin_1.png"
    combined_crop.write_bytes(b"combined")

    cached = [
        {
            "ruler_or_issuer": "Cached Ruler",
            "denomination": "Cached Denomination",
            "estimated_price_inr": "100 - 200",
            "image_path": str(combined_crop),
            "source_pages": [1, 2],
            "source_images": {
                "obverse_page": str(front_image),
                "reverse_page": str(back_image),
                "obverse_crop": str(front_crop),
                "reverse_crop": str(back_crop),
            },
        }
    ]
    (pair_dir / "catalogue.json").write_text(json.dumps(cached), encoding="utf-8")

    def fake_load_segmented_page(image_path, output_dir):
        if "front" in output_dir or "page-01" in output_dir:
            return [{"path": str(front_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]
        return [{"path": str(back_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)

    def fail_if_called(*args, **kwargs):
        raise AssertionError("analyze_coin_image was invoked despite a valid cached catalogue")

    monkeypatch.setattr(process_pairs, "analyze_coin_image", fail_if_called)

    results = process_pairs._analyze_paired_coins(
        str(front_image),
        str(back_image),
        str(tmp_path),
        reverse_back=True,
    )

    assert len(results) == 1
    assert results[0]["ruler_or_issuer"] == "Cached Ruler"


def test_analyze_paired_coins_reanalyzes_when_cached_crop_missing(tmp_path, monkeypatch):
    front_image = tmp_path / "page-3.png"
    back_image = tmp_path / "page-4.png"
    front_image.write_bytes(b"front")
    back_image.write_bytes(b"back")

    pair_dir = tmp_path / "paired_output" / "page-03-04"
    pair_dir.mkdir(parents=True)
    front_crop = pair_dir / "front" / "coin_1.png"
    back_crop = pair_dir / "back" / "coin_1.png"
    front_crop.parent.mkdir(parents=True)
    back_crop.parent.mkdir(parents=True)
    front_crop.write_bytes(b"front-crop")
    back_crop.write_bytes(b"back-crop")

    # Cached catalogue references a crop that no longer exists on disk.
    cached = [
        {
            "image_path": "/nonexistent/coin_1.png",
            "source_images": {
                "obverse_crop": "/nonexistent/coin_1.png",
                "reverse_crop": "/nonexistent/coin_2.png",
            },
        }
    ]
    (pair_dir / "catalogue.json").write_text(json.dumps(cached), encoding="utf-8")

    def fake_load_segmented_page(image_path, output_dir):
        if "front" in output_dir or "page-03" in output_dir:
            return [{"path": str(front_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]
        return [{"path": str(back_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)

    analyzer_calls = []

    def fake_analyze(combined_path, **kwargs):
        analyzer_calls.append(combined_path)
        return {
            "ruler_or_issuer": "Fresh",
            "denomination": "Fresh Coin",
            "estimated_price_inr": "10 - 20",
        }

    # _stitch_pair uses Pillow which we don't have in the sandbox; stub it out.
    monkeypatch.setattr(process_pairs, "_stitch_pair", lambda *a, **kw: None)
    monkeypatch.setattr(process_pairs, "analyze_coin_image", fake_analyze)

    results = process_pairs._analyze_paired_coins(
        str(front_image),
        str(back_image),
        str(tmp_path),
        reverse_back=True,
    )

    assert analyzer_calls, "Expected analyze_coin_image to be called when cache is stale"
    assert results[0]["ruler_or_issuer"] == "Fresh"


def test_analyze_paired_coins_force_reanalyze_bypasses_cache(tmp_path, monkeypatch):
    front_image = tmp_path / "page-5.png"
    back_image = tmp_path / "page-6.png"
    front_image.write_bytes(b"front")
    back_image.write_bytes(b"back")

    pair_dir = tmp_path / "paired_output" / "page-05-06"
    pair_dir.mkdir(parents=True)
    front_crop = pair_dir / "front" / "coin_1.png"
    back_crop = pair_dir / "back" / "coin_1.png"
    front_crop.parent.mkdir(parents=True)
    back_crop.parent.mkdir(parents=True)
    front_crop.write_bytes(b"f")
    back_crop.write_bytes(b"b")

    cached = [
        {
            "image_path": str(front_crop),
            "ruler_or_issuer": "Cached",
            "source_images": {"obverse_crop": str(front_crop), "reverse_crop": str(back_crop)},
        }
    ]
    (pair_dir / "catalogue.json").write_text(json.dumps(cached), encoding="utf-8")

    def fake_load_segmented_page(image_path, output_dir):
        if "front" in output_dir or "page-05" in output_dir:
            return [{"path": str(front_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]
        return [{"path": str(back_crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)
    monkeypatch.setattr(process_pairs, "_stitch_pair", lambda *a, **kw: None)

    calls = []
    monkeypatch.setattr(
        process_pairs,
        "analyze_coin_image",
        lambda *a, **kw: calls.append(1) or {"ruler_or_issuer": "Re-analyzed"},
    )

    results = process_pairs._analyze_paired_coins(
        str(front_image),
        str(back_image),
        str(tmp_path),
        reverse_back=True,
        force_reanalyze=True,
    )

    assert calls, "force_reanalyze=True must trigger a fresh analyze_coin_image call"
    assert results[0]["ruler_or_issuer"] == "Re-analyzed"


def test_analyze_single_page_coins_reuses_cached_catalogue(tmp_path, monkeypatch):
    page_image = tmp_path / "page-9.png"
    page_image.write_bytes(b"page")

    pair_dir = tmp_path / "paired_output" / "page-9"
    pair_dir.mkdir(parents=True)
    crop = pair_dir / "page" / "coin_1.png"
    crop.parent.mkdir()
    crop.write_bytes(b"crop")

    (pair_dir / "catalogue.json").write_text(
        json.dumps(
            [
                {
                    "ruler_or_issuer": "Cached Single",
                    "image_path": str(crop),
                    "source_images": {"crop": str(crop)},
                }
            ]
        ),
        encoding="utf-8",
    )

    def fake_load_segmented_page(image_path, output_dir):
        return [{"path": str(crop), "bbox": {"x": 0, "y": 0, "width": 10, "height": 10}}]

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)

    def fail_if_called(*args, **kwargs):
        raise AssertionError("analyze_coin_image was invoked despite a valid cached catalogue")

    monkeypatch.setattr(process_pairs, "analyze_coin_image", fail_if_called)

    results = process_pairs._analyze_single_page_coins(str(page_image), str(tmp_path))
    assert len(results) == 1
    assert results[0]["ruler_or_issuer"] == "Cached Single"


def test_analyze_single_page_coins_accepts_override_segmentation_dir(tmp_path, monkeypatch):
    page_image = tmp_path / "page-9.png"
    page_image.write_bytes(b"page")

    override_dir = tmp_path / "scan" / "page-09"
    override_dir.mkdir(parents=True)

    seen_dirs = []

    def fake_load_segmented_page(image_path, output_dir):
        seen_dirs.append(output_dir)
        return []

    monkeypatch.setattr(process_pairs, "_load_segmented_page", fake_load_segmented_page)

    process_pairs._analyze_single_page_coins(
        str(page_image),
        str(tmp_path),
        segmentation_dir=str(override_dir),
    )

    assert seen_dirs == [str(override_dir)]
