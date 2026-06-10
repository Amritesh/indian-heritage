"""Reusable helpers for album-level coin ingestion workflows."""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
from pathlib import Path
import re

from dotenv import load_dotenv

from .main import _find_env_path, upload_to_firebase
from .process_pairs import (
    _analyze_paired_coins,
    _analyze_single_page_coins,
    _load_segmented_page,
)


ABSENT_PRICE_SENTINELS = {
    "",
    "n/a",
    "na",
    "none",
    "tbd",
    "unknown",
    "unclear",
    "unreadable",
    "not available",
}

PROJECT_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class AlbumIngestConfig:
    collection: str
    source_batch: str
    existing_data_files: tuple[str, ...] = ()
    skip_pages: tuple[int, ...] = ()


def parse_skip_pages(raw) -> tuple[int, ...]:
    if not raw:
        return ()
    return tuple(
        int(part.strip())
        for part in str(raw).split(",")
        if part.strip()
    )


def _titleize_slug(slug: str) -> str:
    return " ".join(part.capitalize() for part in str(slug or "").replace("_", "-").split("-") if part)


_AH_YEAR_PATTERN = re.compile(r"\bAH\s*\d{1,4}(?:\s*[/-]\s*\d{1,4})?\b", re.IGNORECASE)


def _extract_year_numbers(period_text: str) -> list[int]:
    """Pull AD years out of a free-form period string.

    Hijri-calendar references like "AH 1311/1312" are stripped first so they
    don't leak into the collection's AD min/max range. Only AD years from
    1700 onward (covering British India through Republic of India) and the
    pre-1700 long tail down to 1000 are accepted.
    """
    if not period_text:
        return []
    cleaned = _AH_YEAR_PATTERN.sub(" ", str(period_text))
    return [int(match) for match in re.findall(r"\b(1[0-9]{3}|20[0-9]{2})\b", cleaned)]


def _is_placeholder_stub_item(item: dict) -> bool:
    """Detect 'Item on Page N' rows from partial earlier album runs.

    These rows are written by an early scan-pass before per-coin segmentation
    happens; once real coins are catalogued the corresponding entries live in
    a different image bucket (per-pair coin crops, not whole-page PNGs). The
    placeholders carry no metadata, no price, and a per-page image URL, so
    they're easy to identify and safe to drop.
    """
    if not isinstance(item, dict):
        return True
    title = _as_text(item.get("title")).lower()
    if not title.startswith("item on page"):
        return False
    metadata = item.get("metadata")
    if metadata not in (None, {}, "") and any(
        _as_text(metadata.get(field)) for field in ("ruler_or_issuer", "denomination", "estimated_price_inr")
    ):
        return False
    return True


def derive_collection_metadata(items, *, slug: str) -> dict:
    """Derive collection-level metadata from item rows.

    Returns culture (most common ruler_or_issuer), periodLabel ("min - max" year
    range), displayName (titleized slug), and a one-line description.
    """
    authority_counts: dict[str, int] = {}
    years: list[int] = []

    for item in items:
        metadata = item.get("metadata") or {}
        authority = _as_text(
            metadata.get("ruler_or_issuer")
            or metadata.get("rulerOrIssuer")
            or item.get("culture")
        )
        if authority:
            authority_counts[authority] = authority_counts.get(authority, 0) + 1
        period_text = (
            item.get("period")
            or metadata.get("year_or_period")
            or metadata.get("yearOrPeriod")
            or item.get("dateText")
            or ""
        )
        years.extend(_extract_year_numbers(period_text))

    culture = ""
    if authority_counts:
        culture = max(authority_counts.items(), key=lambda kv: (kv[1], kv[0]))[0]

    period_label = ""
    if years:
        lo, hi = min(years), max(years)
        period_label = f"{lo} - {hi}" if lo != hi else str(lo)

    display_name = _titleize_slug(slug)
    description_parts = [f"Catalogued {display_name} coins"]
    if culture:
        description_parts.append(f"issued by {culture}")
    if period_label:
        description_parts.append(f"({period_label})")
    description = " ".join(description_parts) + "."

    return {
        "culture": culture,
        "periodLabel": period_label,
        "displayName": display_name,
        "description": description,
    }


def _coin_image_dedupe_key(item) -> str:
    image = _as_text(item.get("image"))
    if not image:
        return ""
    if image.lower().startswith("gs://") or image.lower().startswith("http"):
        return image.split("?", 1)[0].lower()
    return Path(image).name.lower()


def merge_album_files_into_canonical(
    *, canonical_path: Path, album_files, album_title: str
) -> dict:
    """Merge per-album JSONs into the canonical {slug}.json file in dedupe order.

    Items are deduplicated by their image URL/basename. Existing items in
    `canonical_path` (if any) are preserved first. This is a pure local
    operation — no Gemini calls, no network I/O.
    """
    canonical_path = Path(canonical_path)
    merged: list[dict] = []
    seen_keys: set[str] = set()

    sources: list[Path] = []
    if canonical_path.is_file():
        sources.append(canonical_path)
    sources.extend(Path(p) for p in album_files if Path(p).is_file() and Path(p) != canonical_path)

    for source in sources:
        try:
            payload = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for item in payload.get("items") or []:
            if not isinstance(item, dict):
                continue
            if _is_placeholder_stub_item(item):
                continue
            key = _coin_image_dedupe_key(item) or _as_text(item.get("id")).lower()
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            merged.append(item)

    # Renumber every item id so the merged file never carries duplicates from
    # different album sources (e.g. regular-1-1 and the upload-result both
    # using "coin-1" as the first id). Items keep their order; only the id
    # field is reassigned.
    used_ids: set[str] = set()
    for index, item in enumerate(merged, start=1):
        new_id = f"coin-{index}"
        while new_id in used_ids:
            index += 1
            new_id = f"coin-{index}"
        item["id"] = new_id
        used_ids.add(new_id)

    canonical_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"album_title": album_title, "items": merged}
    canonical_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    return {"itemCount": len(merged), "path": str(canonical_path)}


def write_enriched_snapshot(
    *,
    snapshot_path: Path,
    slug: str,
    items,
    album_title: str,
) -> dict:
    """Write a firebase-archive-shaped snapshot with derived collection metadata.

    Output shape matches what the supabase ingest pipeline expects:
      { exportedAt, source, collection: { slug, displayName, description,
        culture, periodLabel, heroImage }, items: [...] }
    """
    metadata = derive_collection_metadata(items, slug=slug)
    hero_image = ""
    for item in items:
        image = _as_text(item.get("image"))
        if image:
            hero_image = image
            break

    payload = {
        "exportedAt": _now_iso(),
        "source": "paired-output",
        "collection": {
            "id": slug,
            "slug": slug,
            "name": metadata["displayName"],
            "displayName": metadata["displayName"],
            "description": metadata["description"],
            "longDescription": metadata["description"],
            "culture": metadata["culture"],
            "periodLabel": metadata["periodLabel"],
            "heroImage": hero_image,
        },
        "album_title": album_title,
        "culture": metadata["culture"],
        "periodLabel": metadata["periodLabel"],
        "items": list(items),
    }

    snapshot_path = Path(snapshot_path)
    snapshot_path.parent.mkdir(parents=True, exist_ok=True)
    snapshot_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return metadata


def _now_iso() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _as_text(value) -> str:
    return str(value or "").strip()


def resolve_source_album_dir(images_root, config: AlbumIngestConfig) -> Path:
    return Path(images_root).expanduser().resolve() / config.source_batch


def default_existing_data_files_for_root(collection: str, data_root: Path) -> tuple[str, ...]:
    canonical = data_root / f"{collection}.json"
    if canonical.is_file():
        return (str(canonical),)

    first_album = data_root / f"{collection}-1-1.json"
    return (str(first_album),) if first_album.is_file() else ()


def default_existing_data_files(collection: str) -> tuple[str, ...]:
    return default_existing_data_files_for_root(collection, PROJECT_ROOT / "temp" / "data")


def parse_price_range_inr(value) -> tuple[float | None, float | None]:
    raw = _as_text(value)
    if raw.lower() in ABSENT_PRICE_SENTINELS:
        return None, None

    numbers = [
        float(match.replace(",", ""))
        for match in re.findall(r"\d[\d,]*(?:\.\d+)?", raw)
    ]
    numbers = [number for number in numbers if number >= 0]
    if not numbers or all(number == 0 for number in numbers):
        return None, None

    if len(numbers) == 1:
        return numbers[0], numbers[0]

    first, second = numbers[:2]
    return min(first, second), max(first, second)


def _metadata_value(metadata, *keys):
    for key in keys:
        value = metadata.get(key)
        if _as_text(value):
            return value
    return ""


def audit_collection_items(items) -> dict[str, float | int]:
    audit = {
        "itemCount": 0,
        "pricedCount": 0,
        "missingPrice": 0,
        "missingRulerOrIssuer": 0,
        "missingMintOrPlace": 0,
        "missingDenomination": 0,
        "missingMaterial": 0,
        "placeholderTitleCount": 0,
        "worthMin": 0.0,
        "worthMax": 0.0,
        "worthMidpoint": 0.0,
    }

    for item in items:
        metadata = item.get("metadata") or {}
        price_min, price_max = parse_price_range_inr(
            _metadata_value(metadata, "estimated_price_inr", "estimatedPriceInr", "estimatedPriceINR")
        )

        audit["itemCount"] += 1
        if price_min is None or price_max is None:
            audit["missingPrice"] += 1
        else:
            audit["pricedCount"] += 1
            audit["worthMin"] += price_min
            audit["worthMax"] += price_max
            audit["worthMidpoint"] += (price_min + price_max) / 2

        if not _metadata_value(metadata, "ruler_or_issuer", "rulerOrIssuer"):
            audit["missingRulerOrIssuer"] += 1
        if not (
            _metadata_value(metadata, "mint_or_place", "mintOrPlace")
            or _as_text(item.get("region"))
        ):
            audit["missingMintOrPlace"] += 1
        if not _metadata_value(metadata, "denomination"):
            audit["missingDenomination"] += 1
        if not (_metadata_value(metadata, "material") or item.get("materials")):
            audit["missingMaterial"] += 1
        if _as_text(item.get("title")).startswith("Item on Page"):
            audit["placeholderTitleCount"] += 1

    return audit


def build_sequential_page_plan(page_records):
    sorted_records = sorted(page_records, key=lambda record: record["pageNumber"])
    coin_pages = [
        record["pageNumber"]
        for record in sorted_records
        if record.get("coinCount", 0) > 0
    ]
    skipped_pages = [
        record["pageNumber"]
        for record in sorted_records
        if record.get("coinCount", 0) <= 0
    ]

    pairs = [
        (coin_pages[index], coin_pages[index + 1])
        for index in range(0, len(coin_pages) - 1, 2)
    ]
    single_pages = coin_pages[-1:] if len(coin_pages) % 2 else []

    return {
        "pairs": pairs,
        "singlePages": single_pages,
        "skippedPages": skipped_pages,
        "coinPages": coin_pages,
    }


def _source_page_label(item) -> str:
    source_pages = item.get("source_pages") or item.get("sourcePages") or []
    if isinstance(source_pages, list) and source_pages:
        return "page-" + "-".join(str(page) for page in source_pages)
    return _as_text(item.get("source_page_path") or item.get("sourcePageLabel"))


def group_catalogue_items_by_source_page(items):
    grouped = {}
    for item in items:
        source_page_label = _source_page_label(item) or "upload"
        grouped.setdefault(source_page_label, []).append(item)
    return grouped


def _build_new_item_id(source_batch: str, used_ids: set[str], sequence: int) -> tuple[str, int]:
    while True:
        candidate = f"{source_batch}-coin-{sequence}"
        sequence += 1
        if candidate not in used_ids:
            used_ids.add(candidate)
            return candidate, sequence


def _normalize_new_catalogue_item(item, *, source_batch: str, item_id: str):
    metadata = dict(item.get("metadata") or {})
    metadata.setdefault("type", item.get("type", "coin"))
    metadata.setdefault("ruler_or_issuer", item.get("ruler_or_issuer", ""))
    metadata.setdefault("year_or_period", item.get("year_or_period", item.get("period", "")))
    metadata.setdefault("mint_or_place", item.get("mint_or_place", item.get("region", "")))
    metadata.setdefault("denomination", item.get("denomination", ""))
    metadata.setdefault("series_or_catalog", item.get("series_or_catalog", ""))
    metadata.setdefault("material", item.get("material", ""))
    metadata.setdefault("condition", item.get("condition", ""))
    metadata.setdefault("weight_estimate", item.get("weight_estimate", ""))
    metadata.setdefault("estimated_price_inr", item.get("estimated_price_inr", ""))
    metadata.setdefault("confidence", item.get("confidence", ""))
    metadata["source_batch"] = source_batch
    metadata["source_page_path"] = _source_page_label(item)
    metadata.setdefault("ingestion_mode", item.get("pairing_mode", "auto-paired-pages"))

    ruler = _as_text(metadata.get("ruler_or_issuer"))
    denomination = _as_text(metadata.get("denomination"))
    title = _as_text(item.get("title")) or (
        f"{denomination} - {ruler}".strip(" -") if denomination or ruler else item_id
    )

    material = _as_text(metadata.get("material"))
    notes = item.get("notes")
    if isinstance(notes, str):
        notes = [notes]
    if not isinstance(notes, list):
        notes = []
    if _as_text(item.get("notes")) and not notes:
        notes = [_as_text(item.get("notes"))]

    return {
        **item,
        "id": item_id,
        "title": title,
        "period": _as_text(item.get("period") or metadata.get("year_or_period")),
        "region": _as_text(item.get("region") or metadata.get("mint_or_place")),
        "materials": item.get("materials") or ([material] if material else []),
        "notes": notes,
        "metadata": metadata,
    }


def merge_catalogue_items(existing_items, new_items, *, collection: str, source_batch: str):
    del collection
    merged = [dict(item) for item in existing_items]
    used_ids = {_as_text(item.get("id")) for item in merged if _as_text(item.get("id"))}
    sequence = 1

    for item in new_items:
        item_id, sequence = _build_new_item_id(source_batch, used_ids, sequence)
        merged.append(
            _normalize_new_catalogue_item(
                dict(item),
                source_batch=source_batch,
                item_id=item_id,
            )
        )

    return merged


def load_album_items(data_files):
    items = []
    album_title = ""
    for data_file in data_files:
        path = Path(data_file)
        if not path.is_file():
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        album_title = album_title or _as_text(payload.get("album_title"))
        items.extend(payload.get("items") or [])
    return album_title, items


def _page_number_from_path(path: Path) -> int:
    match = re.fullmatch(r"page-(\d+)\.png", path.name)
    if not match:
        raise ValueError(f"Unsupported page filename: {path.name}")
    return int(match.group(1))


def discover_page_images(source_album_dir: Path):
    return sorted(
        source_album_dir.glob("page-*.png"),
        key=_page_number_from_path,
    )


def scan_dir_for_page(output_root: Path, source_album_dir: Path, page_number: int) -> Path:
    return Path(output_root) / "page_scan" / source_album_dir.name / f"page-{page_number:02d}"


def scan_coin_bearing_pages(
    source_album_dir: Path,
    output_root: Path,
    skip_pages: tuple[int, ...] = (),
):
    page_records = []
    scan_root = Path(output_root) / "page_scan" / source_album_dir.name
    skip_set = set(skip_pages or ())
    page_paths = discover_page_images(source_album_dir)
    total_pages = len(page_paths)
    for index, page_path in enumerate(page_paths, start=1):
        page_number = _page_number_from_path(page_path)
        if page_number in skip_set:
            print(f"  [{index}/{total_pages}] page-{page_number}: skipped by operator")
            page_records.append(
                {
                    "pageNumber": page_number,
                    "imagePath": str(page_path),
                    "coinCount": 0,
                    "status": "skipped",
                    "error": "",
                }
            )
            continue

        scan_dir = scan_root / f"page-{page_number:02d}"
        try:
            coins = _load_segmented_page(str(page_path), str(scan_dir))
            print(f"  [{index}/{total_pages}] page-{page_number}: {len(coins)} coin holder(s) detected")
            page_records.append(
                {
                    "pageNumber": page_number,
                    "imagePath": str(page_path),
                    "coinCount": len(coins),
                    "status": "completed",
                    "error": "",
                }
            )
        except Exception as exc:
            print(f"  [{index}/{total_pages}] page-{page_number}: failed ({exc})")
            page_records.append(
                {
                    "pageNumber": page_number,
                    "imagePath": str(page_path),
                    "coinCount": 0,
                    "status": "failed",
                    "error": str(exc),
                }
            )
    return page_records


def _print_audit(label: str, audit: dict[str, float | int]):
    print(f"{label}:")
    print(f"  Items: {audit['itemCount']}")
    print(f"  Priced items: {audit['pricedCount']}")
    print(f"  Missing price: {audit['missingPrice']}")
    print(f"  Missing ruler/issuer: {audit['missingRulerOrIssuer']}")
    print(f"  Missing mint/place: {audit['missingMintOrPlace']}")
    print(f"  Missing denomination: {audit['missingDenomination']}")
    print(f"  Missing material: {audit['missingMaterial']}")
    print(f"  Placeholder titles: {audit['placeholderTitleCount']}")
    print(f"  Worth min: ₹{audit['worthMin']:,.0f}")
    print(f"  Worth max: ₹{audit['worthMax']:,.0f}")
    print(f"  Worth midpoint: ₹{audit['worthMidpoint']:,.0f}")


def parse_pair_overrides(raw):
    """Parse a manual pair string like '5:6,7:8,12:' into [(5,6),(7,8),(12,None)]."""
    if not raw:
        return None
    pairs: list[tuple[int, int | None]] = []
    for chunk in str(raw).split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        if ":" not in chunk:
            raise ValueError(
                f"Pair override '{chunk}' must use 'front:back' or 'front:' for a single page."
            )
        front_str, back_str = chunk.split(":", 1)
        front = int(front_str.strip())
        back_str = back_str.strip()
        back = int(back_str) if back_str else None
        pairs.append((front, back))
    return pairs


def _build_plan_from_pair_overrides(
    pair_overrides: list[tuple[int, int | None]],
    page_records,
):
    coin_count_by_page = {
        record["pageNumber"]: record.get("coinCount", 0)
        for record in page_records
    }
    pairs: list[tuple[int, int]] = []
    singles: list[int] = []
    for front, back in pair_overrides:
        if back is None:
            singles.append(front)
        else:
            pairs.append((front, back))
    listed_pages = {p for pair in pair_overrides for p in pair if p is not None}
    skipped = [
        record["pageNumber"]
        for record in page_records
        if record["pageNumber"] not in listed_pages
    ]
    coin_pages = [p for pair in pairs for p in pair] + singles
    return {
        "pairs": pairs,
        "singlePages": singles,
        "skippedPages": sorted(skipped),
        "coinPages": coin_pages,
        "coinCountByPage": coin_count_by_page,
    }


def warn_on_pair_count_mismatch(page_plan: dict, *, raise_on_mismatch: bool = False):
    """Print a loud warning when paired pages report different coin holder counts.

    The auto-pairer trims to min(len(front), len(back)) which silently drops
    coins from the longer page. That breaks data quality without leaving a
    trace, so we surface every mismatch here and (optionally) abort.
    """
    coin_counts = page_plan.get("coinCountByPage") or {}
    if not coin_counts:
        return []
    mismatches = []
    for front, back in page_plan.get("pairs", []):
        front_count = coin_counts.get(front, 0)
        back_count = coin_counts.get(back, 0)
        if front_count != back_count:
            mismatches.append((front, back, front_count, back_count))
    if mismatches:
        print()
        print("!! WARNING: paired pages have mismatched coin counts:")
        for front, back, fc, bc in mismatches:
            print(f"   page-{front} ({fc} coins) <-> page-{back} ({bc} coins) — extras will be silently dropped.")
        print("   Re-run with --pairs '<manual_pair_list>' to fix.")
        if raise_on_mismatch:
            raise ValueError(
                f"{len(mismatches)} pair(s) have mismatched coin counts. "
                "Pass --pairs to override or --skip-pages to drop bad pages."
            )
    return mismatches


def run_album_ingest(
    *,
    images_root,
    output_root,
    config: AlbumIngestConfig,
    audit_only=False,
    dry_run=False,
    upload=False,
    force_reanalyze=False,
    pair_overrides=None,
):
    existing_files = config.existing_data_files or default_existing_data_files(config.collection)
    album_title, existing_items = load_album_items(existing_files)
    before_audit = audit_collection_items(existing_items)

    print("=== Album Ingest Audit ===")
    print(f"Collection: {config.collection}")
    print(f"Source batch: {config.source_batch}")
    if album_title:
        print(f"Existing album title: {album_title}")
    _print_audit("Current totals", before_audit)

    if audit_only:
        return {"beforeAudit": before_audit, "status": "audit_only"}

    load_dotenv(_find_env_path())
    if not os.environ.get("GEMINI_API_KEY"):
        raise RuntimeError("GEMINI_API_KEY is required for segmentation and analysis. Add it to backend/.env")

    source_album_dir = resolve_source_album_dir(images_root, config)
    if not source_album_dir.is_dir():
        raise FileNotFoundError(f"Source album folder not found: {source_album_dir}")

    output_path = Path(output_root).expanduser().resolve()
    output_path.mkdir(parents=True, exist_ok=True)

    print("\n=== Page Discovery ===")
    page_records = scan_coin_bearing_pages(
        source_album_dir, output_path, skip_pages=config.skip_pages
    )
    if pair_overrides:
        page_plan = _build_plan_from_pair_overrides(pair_overrides, page_records)
        print("(using --pairs override; auto-pairing skipped)")
    else:
        page_plan = build_sequential_page_plan(page_records)
        page_plan["coinCountByPage"] = {
            record["pageNumber"]: record.get("coinCount", 0)
            for record in page_records
        }
    print(f"Pages scanned: {len(page_records)}")
    print(f"Coin-bearing pages: {page_plan['coinPages']}")
    print(f"Skipped empty/failed/operator pages: {page_plan['skippedPages']}")
    print(f"Pairs: {page_plan['pairs']}")
    print(f"Single pages: {page_plan['singlePages']}")
    warn_on_pair_count_mismatch(page_plan)

    print("\n=== Paired Analysis ===")
    if force_reanalyze:
        print("(force_reanalyze=True — cached pair catalogues will be ignored)")
    new_items = []
    total_pairs = len(page_plan["pairs"])
    for pair_index, (front_page, back_page) in enumerate(page_plan["pairs"], start=1):
        print(
            f"[{pair_index}/{total_pairs}] Pair page-{front_page} + page-{back_page} "
            f"(reverse right-to-left)"
        )
        new_items.extend(
            _analyze_paired_coins(
                str(source_album_dir / f"page-{front_page}.png"),
                str(source_album_dir / f"page-{back_page}.png"),
                str(source_album_dir),
                reverse_back=True,
                front_segmentation_dir=str(
                    scan_dir_for_page(output_path, source_album_dir, front_page)
                ),
                back_segmentation_dir=str(
                    scan_dir_for_page(output_path, source_album_dir, back_page)
                ),
                force_reanalyze=force_reanalyze,
            )
        )
    for page_number in page_plan["singlePages"]:
        print(f"Single page-{page_number}")
        new_items.extend(
            _analyze_single_page_coins(
                str(source_album_dir / f"page-{page_number}.png"),
                str(source_album_dir),
                segmentation_dir=str(
                    scan_dir_for_page(output_path, source_album_dir, page_number)
                ),
                force_reanalyze=force_reanalyze,
            )
        )

    merged_items = merge_catalogue_items(
        existing_items,
        new_items,
        collection=config.collection,
        source_batch=config.source_batch,
    )
    after_audit = audit_collection_items(merged_items)

    print("\n=== Final Totals ===")
    print(f"New analyzed items: {len(new_items)}")
    _print_audit("Projected totals", after_audit)

    if upload:
        upload_results = []
        for source_page_label, page_items in group_catalogue_items_by_source_page(new_items).items():
            upload_result = upload_to_firebase(
                page_items,
                config.collection,
                source_page_path=source_page_label,
                clear_collection=False,
                source_batch=config.source_batch,
                ingestion_mode="auto-paired-pages",
            )
            upload_results.append(upload_result)
            print(f"Upload {source_page_label}: {upload_result}")
    elif dry_run:
        print("Dry run: no upload or collection rewrite performed.")
    else:
        print("No write flag supplied: no upload or collection rewrite performed.")

    return {
        "beforeAudit": before_audit,
        "afterAudit": after_audit,
        "pageRecords": page_records,
        "pagePlan": page_plan,
        "newItemCount": len(new_items),
        "status": "uploaded" if upload else "dry_run",
    }
