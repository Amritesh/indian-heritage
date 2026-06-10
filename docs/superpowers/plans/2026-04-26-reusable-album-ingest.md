# Reusable Album Ingest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a reusable terminal-friendly album ingestion automation and configure it for `regular-2-2` into the canonical `regular` collection.

**Architecture:** Shared Python helpers in `coin_cataloguer.album_ingest` handle price auditing, coin-bearing page pairing, paired analysis orchestration, and local/snapshot merge behavior. `coin_cataloguer.regular_ingest` is a thin CLI wrapper with defaults for the regular collection. Existing `process_pairs` and upload bridge remain the analysis/upload primitives.

**Tech Stack:** Python 3, pytest, existing CrewAI/Gemini tools, Firebase-compatible upload bridge, local JSON snapshots.

---

### Task 1: Audit Helpers

**Files:**
- Create: `backend/coin_cataloguer/album_ingest.py`
- Test: `backend/coin_cataloguer/tests/test_album_ingest.py`

- [ ] **Step 1: Write failing tests for price parsing and audit totals**

```python
from coin_cataloguer.album_ingest import audit_collection_items, parse_price_range_inr


def test_parse_price_range_inr_handles_ranges_single_values_and_absent_sentinels():
    assert parse_price_range_inr("₹20 - 100") == (20.0, 100.0)
    assert parse_price_range_inr("1 - 5 INR") == (1.0, 5.0)
    assert parse_price_range_inr("250") == (250.0, 250.0)
    assert parse_price_range_inr("N/A") == (None, None)
    assert parse_price_range_inr("0") == (None, None)


def test_audit_collection_items_counts_missing_metadata_and_worth():
    audit = audit_collection_items([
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
    ])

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
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py -q`
Expected: FAIL because `coin_cataloguer.album_ingest` does not exist.

- [ ] **Step 3: Implement minimal audit helpers**

Create `album_ingest.py` with:

```python
ABSENT_PRICE_SENTINELS = {"", "n/a", "na", "none", "tbd", "unknown", "unclear", "unreadable", "not available"}


def parse_price_range_inr(value):
    raw = str(value or "").strip()
    if raw.lower() in ABSENT_PRICE_SENTINELS:
        return (None, None)
    numbers = [float(match.replace(",", "")) for match in re.findall(r"\d[\d,]*(?:\.\d+)?", raw)]
    numbers = [number for number in numbers if number >= 0]
    if not numbers or all(number == 0 for number in numbers):
        return (None, None)
    if len(numbers) == 1:
        return (numbers[0], numbers[0])
    return (min(numbers[0], numbers[1]), max(numbers[0], numbers[1]))


def audit_collection_items(items):
    totals = {"itemCount": 0, "pricedCount": 0, "missingPrice": 0, "missingRulerOrIssuer": 0, "missingMintOrPlace": 0, "missingDenomination": 0, "missingMaterial": 0, "placeholderTitleCount": 0, "worthMin": 0, "worthMax": 0, "worthMidpoint": 0}
    for item in items:
        metadata = item.get("metadata") or {}
        price_min, price_max = parse_price_range_inr(metadata.get("estimated_price_inr") or metadata.get("estimatedPriceInr"))
        totals["itemCount"] += 1
        if price_min is None or price_max is None:
            totals["missingPrice"] += 1
        else:
            totals["pricedCount"] += 1
            totals["worthMin"] += price_min
            totals["worthMax"] += price_max
            totals["worthMidpoint"] += (price_min + price_max) / 2
        if not str(metadata.get("ruler_or_issuer") or metadata.get("rulerOrIssuer") or "").strip():
            totals["missingRulerOrIssuer"] += 1
        if not str(metadata.get("mint_or_place") or metadata.get("mintOrPlace") or item.get("region") or "").strip():
            totals["missingMintOrPlace"] += 1
        if not str(metadata.get("denomination") or "").strip():
            totals["missingDenomination"] += 1
        if not str(metadata.get("material") or "").strip() and not item.get("materials"):
            totals["missingMaterial"] += 1
        if str(item.get("title") or "").startswith("Item on Page"):
            totals["placeholderTitleCount"] += 1
    return totals
```

- [ ] **Step 4: Run tests and verify they pass**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py -q`
Expected: PASS.

### Task 2: Generic Page Pairing

**Files:**
- Modify: `backend/coin_cataloguer/album_ingest.py`
- Test: `backend/coin_cataloguer/tests/test_album_ingest.py`

- [ ] **Step 1: Write failing tests for sequential coin-page pairing**

```python
from coin_cataloguer.album_ingest import build_sequential_page_plan


def test_build_sequential_page_plan_skips_empty_pages_and_pairs_coin_pages():
    plan = build_sequential_page_plan([
        {"pageNumber": 1, "coinCount": 0, "imagePath": "/album/page-1.png"},
        {"pageNumber": 2, "coinCount": 4, "imagePath": "/album/page-2.png"},
        {"pageNumber": 3, "coinCount": 0, "imagePath": "/album/page-3.png"},
        {"pageNumber": 4, "coinCount": 4, "imagePath": "/album/page-4.png"},
        {"pageNumber": 5, "coinCount": 3, "imagePath": "/album/page-5.png"},
    ])

    assert plan["skippedPages"] == [1, 3]
    assert plan["pairs"] == [(2, 4)]
    assert plan["singlePages"] == [5]
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py::test_build_sequential_page_plan_skips_empty_pages_and_pairs_coin_pages -q`
Expected: FAIL because `build_sequential_page_plan` does not exist.

- [ ] **Step 3: Implement pairing helper**

Add:

```python
def build_sequential_page_plan(page_records):
    coin_pages = [record["pageNumber"] for record in sorted(page_records, key=lambda record: record["pageNumber"]) if record.get("coinCount", 0) > 0]
    skipped_pages = [record["pageNumber"] for record in sorted(page_records, key=lambda record: record["pageNumber"]) if record.get("coinCount", 0) <= 0]
    pairs = [(coin_pages[index], coin_pages[index + 1]) for index in range(0, len(coin_pages) - 1, 2)]
    single_pages = coin_pages[-1:] if len(coin_pages) % 2 else []
    return {"pairs": pairs, "singlePages": single_pages, "skippedPages": skipped_pages}
```

- [ ] **Step 4: Run tests and verify they pass**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py -q`
Expected: PASS.

### Task 3: Generic CLI Orchestration

**Files:**
- Modify: `backend/coin_cataloguer/album_ingest.py`
- Create: `backend/coin_cataloguer/regular_ingest.py`
- Test: `backend/coin_cataloguer/tests/test_album_ingest.py`

- [ ] **Step 1: Write failing tests for argument parsing and source paths**

```python
from coin_cataloguer.album_ingest import AlbumIngestConfig, resolve_source_album_dir
from coin_cataloguer.regular_ingest import parse_args


def test_resolve_source_album_dir_joins_images_root_and_source_batch():
    config = AlbumIngestConfig(collection="regular", source_batch="regular-2-2")
    assert str(resolve_source_album_dir("/repo/temp/backend/data", config)).endswith("temp/backend/data/regular-2-2")


def test_regular_parse_args_defaults_to_regular_collection_and_regular_2_2_source():
    args = parse_args(["--images-root", "/repo/temp/backend/data", "--output-root", "/repo/temp/output/regular", "--audit-only"])
    assert args.collection == "regular"
    assert args.source_batch == "regular-2-2"
    assert args.audit_only is True
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py -q`
Expected: FAIL because config/path/CLI symbols are missing.

- [ ] **Step 3: Implement config and CLI skeleton**

Add `AlbumIngestConfig`, `resolve_source_album_dir`, `run_album_ingest`, and a `regular_ingest.py` wrapper that calls shared orchestration.

- [ ] **Step 4: Run tests and verify they pass**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py -q`
Expected: PASS.

### Task 4: Merge Output And Documentation

**Files:**
- Modify: `backend/coin_cataloguer/album_ingest.py`
- Modify: `README.md`
- Test: `backend/coin_cataloguer/tests/test_album_ingest.py`

- [ ] **Step 1: Write failing tests for non-destructive merge ids**

```python
from coin_cataloguer.album_ingest import merge_catalogue_items


def test_merge_catalogue_items_preserves_existing_and_appends_new_with_source_batch():
    merged = merge_catalogue_items(
        [{"id": "coin-1", "title": "Existing"}],
        [{"title": "New", "metadata": {"source_batch": "regular-2-2"}}],
        collection="regular",
        source_batch="regular-2-2",
    )

    assert [item["id"] for item in merged] == ["coin-1", "regular-2-2-coin-1"]
    assert merged[1]["metadata"]["source_batch"] == "regular-2-2"
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py::test_merge_catalogue_items_preserves_existing_and_appends_new_with_source_batch -q`
Expected: FAIL because `merge_catalogue_items` does not exist.

- [ ] **Step 3: Implement merge helper and README command examples**

Implement `merge_catalogue_items` and document:

```bash
cd backend
python -m coin_cataloguer.regular_ingest --images-root ../temp/backend/data --output-root ../temp/output/regular --audit-only
python -m coin_cataloguer.regular_ingest --images-root ../temp/backend/data --output-root ../temp/output/regular --dry-run
python -m coin_cataloguer.regular_ingest --images-root ../temp/backend/data --output-root ../temp/output/regular --upload
```

- [ ] **Step 4: Run focused and existing related tests**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py coin_cataloguer/tests/test_process_pairs.py -q`
Expected: PASS.

### Task 5: Verification

**Files:**
- Verify all touched files.

- [ ] **Step 1: Run backend Python tests for ingestion area**

Run: `cd backend && python -m pytest coin_cataloguer/tests/test_album_ingest.py coin_cataloguer/tests/test_process_pairs.py coin_cataloguer/tests/test_batch_ingest.py -q`
Expected: PASS.

- [ ] **Step 2: Run audit-only command**

Run: `cd backend && python -m coin_cataloguer.regular_ingest --images-root ../temp/backend/data --output-root ../temp/output/regular --audit-only`
Expected: exits 0 and prints current regular audit totals.

- [ ] **Step 3: Check git diff**

Run: `git diff --stat`
Expected: only reusable ingest files, regular wrapper, tests, README, and this plan changed.
