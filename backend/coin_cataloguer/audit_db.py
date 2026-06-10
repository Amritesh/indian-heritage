"""Read-only audit over the local snapshot files used by the Supabase ingest.

Complements `frontend/scripts/verify-supabase-migration.ts` (which compares
Firebase snapshot counts against the live Supabase row counts). This script
inspects every `backend-support/snapshots/firebase-archive/*.json` plus
`temp/data/*.json` snapshot, runs the same derivation logic the supabase
ingest pipeline uses (so what we report is what would be written), and flags
issues that hurt search / sort / filter / tag / index quality on the live UI:

  * Items with no `period` AND no derivable AD year — they sort to the end.
  * Items with empty `metadata.estimated_price_inr` — they contribute zero
    to estimated worth aggregates.
  * Items with empty `metadata.ruler_or_issuer` — break the canonical
    authority/issuer entity chain.
  * Items with empty `metadata.denomination` — break tag generation.
  * Items with no image storage path — won't render on the gallery.
  * Snapshots whose `collection.displayName` doesn't match the slug-derived
    title (the bug that made `regular` appear as "Early Coinage").
  * Placeholder `Item on Page N` rows still leaking into a snapshot.
  * Duplicate item ids inside a single snapshot.

Usage:
  python -m coin_cataloguer.audit_db                       # all snapshots
  python -m coin_cataloguer.audit_db --collection regular  # one collection
  python -m coin_cataloguer.audit_db --json                # machine-readable
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from .album_ingest import (
    PROJECT_ROOT,
    _is_placeholder_stub_item,
    derive_collection_metadata,
    parse_price_range_inr,
)


SNAPSHOT_DIRS = [
    PROJECT_ROOT / "backend-support" / "snapshots" / "firebase-archive",
    PROJECT_ROOT / "temp" / "data",
]

# These slugs in temp/data/ are configuration / supporting files, not
# collection snapshots, and should be skipped during the audit.
NON_COLLECTION_SLUGS = {
    "collections",
    "price-validation-rates-2026-04-03",
    "search_index",
}


def _as_text(value) -> str:
    return str(value or "").strip()


def _metadata_value(metadata: dict, *keys) -> str:
    """Read a metadata field tolerating both snake_case and camelCase keys."""
    if not isinstance(metadata, dict):
        return ""
    for key in keys:
        if key in metadata and _as_text(metadata.get(key)):
            return _as_text(metadata.get(key))
    return ""


_ALBUM_SUFFIX = re.compile(r"-(\d+)-\1$")


def _is_album_specific_slug(slug: str) -> bool:
    """Detect per-album slugs like regular-1-1, mughals-2-2, etc."""
    return bool(_ALBUM_SUFFIX.search(slug)) or slug.endswith("-auto")


def _load_snapshots(slug_filter: str | None, include_drafts: bool = False) -> list[tuple[str, Path, dict]]:
    found: dict[str, tuple[Path, dict]] = {}
    archive_dir = SNAPSHOT_DIRS[0]
    archive_slugs: set[str] = set()
    if archive_dir.is_dir():
        archive_slugs = {p.stem for p in archive_dir.glob("*.json")}

    for directory in SNAPSHOT_DIRS:
        if not directory.is_dir():
            continue
        is_drafts_dir = directory != archive_dir
        for path in sorted(directory.glob("*.json")):
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            slug = (
                payload.get("collection", {}).get("slug")
                if isinstance(payload.get("collection"), dict)
                else None
            ) or path.stem

            if slug in NON_COLLECTION_SLUGS:
                continue
            if _is_album_specific_slug(slug):
                continue
            if slug_filter and slug != slug_filter:
                continue
            # By default skip temp/data drafts that aren't backed by a
            # firebase-archive snapshot — they're work-in-progress dumps,
            # not published collections.
            if is_drafts_dir and slug not in archive_slugs and not include_drafts:
                continue

            # Prefer the firebase-archive copy over temp/data when both exist.
            if slug in found and "firebase-archive" in str(found[slug][0]):
                continue
            found[slug] = (path, payload)
    return [(slug, path, payload) for slug, (path, payload) in sorted(found.items())]


def _items_of(payload: dict) -> list[dict]:
    return [item for item in (payload.get("items") or []) if isinstance(item, dict)]


_YEAR_PATTERN = re.compile(r"\b(\d{3,4})\b")
# Anything outside this range is almost certainly a misread on a coin scan.
# Adjust per collection if you start ingesting genuinely ancient coinage —
# e.g. early-coinage tolerates BCE / 4-digit-CE only, but the rest of the
# numismatic catalog is post-1500 CE.
_PLAUSIBLE_YEAR_RANGES_BY_COLLECTION = {
    "early-coinage": (-500, 800),
    "sultanate": (1100, 1700),
    "mughals": (1500, 1900),
    "british": (1700, 1950),
    "princely-states": (1700, 1950),
    "indian-foreign-rulers": (1400, 1962),
    "regular": (1947, 2030),
}
_DEFAULT_PLAUSIBLE_YEAR_RANGE = (1500, 2030)


def _extract_years(text: str) -> list[int]:
    return [int(match) for match in _YEAR_PATTERN.findall(text or "")]


def _is_empty_holder(item: dict, metadata: dict) -> bool:
    """An empty holder = no coin in the slot AND no usable metadata.

    We only flag rows that look like literal placeholders. A genuine coin row
    is allowed to have a missing field or two; this targets the case where the
    OCR pass produced a blank stub because the holder slot had no coin.
    """
    if _is_placeholder_stub_item(item):
        return True
    has_title = bool(_as_text(item.get("title")))
    has_denomination = bool(_metadata_value(metadata, "denomination"))
    has_ruler = bool(_metadata_value(metadata, "ruler_or_issuer", "rulerOrIssuer"))
    has_year = bool(_metadata_value(metadata, "year_or_period", "yearOrPeriod") or _as_text(item.get("period")))
    has_image = bool(
        _as_text(item.get("image"))
        or _as_text(item.get("imageUrl"))
        or (
            isinstance(item.get("primaryMedia"), dict)
            and (
                _as_text(item["primaryMedia"].get("storagePath"))
                or _as_text(item["primaryMedia"].get("gsUrl"))
            )
        )
    )
    # No coin in holder + no metadata at all → safe to drop.
    return not has_image and not (has_title or has_denomination or has_ruler or has_year)


def _flag_year_anomalies(slug: str, items: list[dict]) -> list[tuple[str, int, str]]:
    """Return (item_id, year, reason) for items whose period year looks wrong."""
    low, high = _PLAUSIBLE_YEAR_RANGES_BY_COLLECTION.get(slug, _DEFAULT_PLAUSIBLE_YEAR_RANGE)
    anomalies = []
    for item in items:
        metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
        text = _metadata_value(metadata, "year_or_period", "yearOrPeriod") or _as_text(item.get("period"))
        years = _extract_years(text)
        for year in years:
            if year < low or year > high:
                anomalies.append((_as_text(item.get("id")), year, f"outside expected {low}-{high} for {slug}"))
                break
    return anomalies


def _flag_price_outliers(items: list[dict]) -> list[tuple[str, str, float, float]]:
    """Find prices that are wildly out of band vs same-denomination peers.

    For each denomination bucket we compute the median midpoint and flag any
    item whose midpoint is >5x or <0.2x the median. That ratio catches the
    "2007 Noida coin priced at 40,000 vs 300-500" case without flagging
    legitimate spread between mint variants.
    """
    by_denom: dict[str, list[tuple[str, float, float]]] = {}
    for item in items:
        metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
        denom = _metadata_value(metadata, "denomination").lower().strip()
        if not denom:
            continue
        price_value = _metadata_value(metadata, "estimated_price_inr", "estimatedPriceInr", "estimatedPriceINR")
        pmin, pmax = parse_price_range_inr(price_value)
        if pmin is None or pmax is None:
            continue
        midpoint = (pmin + pmax) / 2
        if midpoint <= 0:
            continue
        by_denom.setdefault(denom, []).append((_as_text(item.get("id")), midpoint, pmin))

    outliers = []
    for denom, rows in by_denom.items():
        if len(rows) < 4:
            # Need a few peers before "median" means anything.
            continue
        midpoints = sorted(r[1] for r in rows)
        median = midpoints[len(midpoints) // 2]
        if median <= 0:
            continue
        for item_id, mid, pmin in rows:
            ratio = mid / median
            if ratio > 5 or ratio < 0.2:
                outliers.append((item_id, denom, mid, median))
    return outliers


def _audit_collection(slug: str, path: Path, payload: dict) -> dict:
    items = _items_of(payload)
    issues: list[str] = []

    # Collection-level shape checks
    coll = payload.get("collection") if isinstance(payload.get("collection"), dict) else {}
    expected_display = slug.replace("-", " ").replace("_", " ").title()
    snapshot_display = _as_text(coll.get("displayName"))
    if coll and snapshot_display and snapshot_display.lower() != expected_display.lower() and "-" not in snapshot_display.lower():
        # Allow custom display titles like "Mughals" or "British India". Only flag
        # when the snapshot title looks like another collection's title entirely
        # (e.g. regular.json carrying "Early Coinage").
        snapshot_slug_guess = snapshot_display.lower().replace(" ", "-")
        if snapshot_slug_guess != slug and (PROJECT_ROOT / "backend-support" / "snapshots" / "firebase-archive" / f"{snapshot_slug_guess}.json").exists():
            issues.append(
                f"displayName '{snapshot_display}' looks like a different collection's title (expected something like '{expected_display}')"
            )

    if coll and not _as_text(coll.get("culture")):
        issues.append("collection.culture is empty (period/culture chips will not render)")
    if coll and not _as_text(coll.get("periodLabel")):
        issues.append("collection.periodLabel is empty (period chip will show '—')")

    # Item-level checks
    placeholders = sum(1 for item in items if _is_placeholder_stub_item(item))
    no_period = 0
    no_price = 0
    no_ruler = 0
    no_denomination = 0
    no_image = 0
    empty_holders: list[str] = []
    seen_ids: Counter[str] = Counter()

    sum_min = 0.0
    sum_max = 0.0
    priced = 0

    for item in items:
        seen_ids[_as_text(item.get("id"))] += 1
        metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
        if _is_empty_holder(item, metadata):
            empty_holders.append(_as_text(item.get("id")))
        period = (
            _as_text(item.get("period"))
            or _metadata_value(metadata, "year_or_period", "yearOrPeriod")
            or _as_text(item.get("dateText"))
        )
        if not period or period.lower() == "unknown period":
            no_period += 1

        price_value = (
            _metadata_value(metadata, "estimated_price_inr", "estimatedPriceInr", "estimatedPriceINR")
            or _as_text(item.get("estimatedPriceAvg"))
            or (
                f"{item['estimatedPriceMin']} - {item['estimatedPriceMax']}"
                if item.get("estimatedPriceMin") is not None and item.get("estimatedPriceMax") is not None
                else ""
            )
        )
        price_min, price_max = parse_price_range_inr(price_value)
        if price_min is None or price_max is None:
            no_price += 1
        else:
            priced += 1
            sum_min += price_min
            sum_max += price_max

        if not _metadata_value(metadata, "ruler_or_issuer", "rulerOrIssuer"):
            no_ruler += 1
        if not _metadata_value(metadata, "denomination"):
            no_denomination += 1

        image = _as_text(item.get("image")) or _as_text(item.get("imageUrl"))
        primary = item.get("primaryMedia") if isinstance(item.get("primaryMedia"), dict) else None
        if primary:
            image = image or _as_text(primary.get("storagePath")) or _as_text(primary.get("gsUrl"))
        if not image:
            no_image += 1

    duplicate_ids = [item_id for item_id, count in seen_ids.items() if item_id and count > 1]

    year_anomalies = _flag_year_anomalies(slug, items)
    price_outliers = _flag_price_outliers(items)

    if placeholders:
        issues.append(f"{placeholders} placeholder 'Item on Page N' rows still present (run repair_collection)")
    if empty_holders:
        sample = empty_holders[:5]
        more = "" if len(empty_holders) <= 5 else f" (+{len(empty_holders) - 5} more)"
        issues.append(f"{len(empty_holders)} empty coin-holder row(s) with no metadata or image — should be deleted: {sample}{more}")
    if year_anomalies:
        sample = year_anomalies[:5]
        more = "" if len(year_anomalies) <= 5 else f" (+{len(year_anomalies) - 5} more)"
        rendered = ", ".join(f"{iid}={year}" for iid, year, _ in sample)
        issues.append(f"{len(year_anomalies)} item(s) with implausible year (e.g. 1894 vs 1994 misreads): {rendered}{more}")
    if price_outliers:
        sample = price_outliers[:5]
        more = "" if len(price_outliers) <= 5 else f" (+{len(price_outliers) - 5} more)"
        rendered = ", ".join(
            f"{iid} ({denom}: ₹{int(mid):,} vs median ₹{int(med):,})"
            for iid, denom, mid, med in sample
        )
        issues.append(f"{len(price_outliers)} price outlier(s) >5x or <0.2x the same-denomination median: {rendered}{more}")
    if duplicate_ids:
        issues.append(f"{len(duplicate_ids)} duplicate item id(s): {duplicate_ids[:5]}{'...' if len(duplicate_ids) > 5 else ''}")
    if no_period:
        issues.append(f"{no_period}/{len(items)} items have no period text — they will sort to the bottom")
    if no_price:
        issues.append(f"{no_price}/{len(items)} items have no parsable estimated_price_inr — excluded from worth aggregates")
    if no_ruler:
        issues.append(f"{no_ruler}/{len(items)} items have no ruler_or_issuer — entity / search / tag chain breaks")
    if no_denomination:
        issues.append(f"{no_denomination}/{len(items)} items have no denomination — breaks tag generation")
    if no_image:
        issues.append(f"{no_image}/{len(items)} items have no image storage path — gallery card will be blank")

    derived = derive_collection_metadata(items, slug=slug)

    return {
        "slug": slug,
        "snapshotPath": str(path),
        "itemCount": len(items),
        "pricedCount": priced,
        "estimatedWorthMin": round(sum_min),
        "estimatedWorthMax": round(sum_max),
        "estimatedWorthMidpoint": round((sum_min + sum_max) / 2),
        "derivedCulture": derived["culture"],
        "derivedPeriodLabel": derived["periodLabel"],
        "snapshotCulture": _as_text(coll.get("culture")) if coll else "",
        "snapshotPeriodLabel": _as_text(coll.get("periodLabel")) if coll else "",
        "issues": issues,
    }


def _print_human(reports: list[dict]) -> int:
    overall_issues = 0
    grand_items = 0
    grand_priced = 0
    grand_min = 0
    grand_max = 0

    for report in reports:
        print(f"\n=== {report['slug']} ({report['itemCount']} items, {report['pricedCount']} priced) ===")
        print(f"  Snapshot: {report['snapshotPath']}")
        print(f"  Derived culture: {report['derivedCulture'] or '(empty)'}")
        print(f"  Derived periodLabel: {report['derivedPeriodLabel'] or '(empty)'}")
        if report["snapshotCulture"] and report["snapshotCulture"] != report["derivedCulture"]:
            print(f"  WARN: snapshot.culture '{report['snapshotCulture']}' differs from derived")
        if report["snapshotPeriodLabel"] and report["snapshotPeriodLabel"] != report["derivedPeriodLabel"]:
            print(f"  WARN: snapshot.periodLabel '{report['snapshotPeriodLabel']}' differs from derived")
        print(f"  Estimated worth: ₹{report['estimatedWorthMin']:,} - ₹{report['estimatedWorthMax']:,} (midpoint ₹{report['estimatedWorthMidpoint']:,})")
        if report["issues"]:
            print(f"  Issues ({len(report['issues'])}):")
            for issue in report["issues"]:
                print(f"    - {issue}")
            overall_issues += len(report["issues"])
        else:
            print("  No issues found.")
        grand_items += report["itemCount"]
        grand_priced += report["pricedCount"]
        grand_min += report["estimatedWorthMin"]
        grand_max += report["estimatedWorthMax"]

    print()
    print("=== Overall ===")
    print(f"Collections audited: {len(reports)}")
    print(f"Total items: {grand_items} ({grand_priced} priced)")
    print(f"Total estimated worth: ₹{grand_min:,} - ₹{grand_max:,} (midpoint ₹{(grand_min + grand_max) // 2:,})")
    print(f"Total issues across collections: {overall_issues}")
    if overall_issues:
        print()
        print("Recommended next steps:")
        print("  - For empty culture/periodLabel:  python -m coin_cataloguer.repair_collection --collection {slug}")
        print("  - For Supabase row count drift:   npx tsx frontend/scripts/verify-supabase-migration.ts")
        print("  - To re-sync everything:          npx tsx frontend/scripts/ingest-collection-crew.ts --replace")
    return 0 if overall_issues == 0 else 1


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--collection", default="", help="Limit audit to one collection slug.")
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON only.")
    parser.add_argument(
        "--include-drafts",
        action="store_true",
        help="Also audit temp/data/*.json drafts that have no firebase-archive snapshot.",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    snapshots = _load_snapshots(
        args.collection.strip() or None,
        include_drafts=args.include_drafts,
    )
    reports = [_audit_collection(slug, path, payload) for slug, path, payload in snapshots]

    if args.json:
        print(json.dumps(reports, indent=2, ensure_ascii=False))
        return 0

    return _print_human(reports)


if __name__ == "__main__":
    sys.exit(main())
