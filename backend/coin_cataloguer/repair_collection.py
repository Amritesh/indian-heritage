"""Repair a collection's local data files and snapshot WITHOUT re-running Gemini.

This is the safety-net tool when something has gone wrong with prior ingest
runs but the per-coin catalogue data is already correct on disk.

What it does (all idempotent, no network calls except the optional Firebase
RTDB push):

  1. Merges every album-specific JSON for the collection
     (e.g. temp/data/regular-1-1.json, regular-2-2.json, ...) plus the
     existing canonical temp/data/{slug}.json into a deduped item list.
  2. Rewrites temp/data/{slug}.json with the merged items and the album_title
     overridden so it matches the slug (no more "Early Coinage" leaking into
     /collections/regular).
  3. Derives collection-level culture (most-common ruler/issuer) and
     periodLabel ("min - max" year range) from the items and writes those
     into both the canonical file (for compatibility) and a fresh
     backend-support/snapshots/firebase-archive/{slug}.json snapshot in the
     firebase-archive shape that the supabase ingest crew consumes.
  4. Optionally pushes the same merged collection_details payload back to
     Firebase RTDB so the legacy compat bridge agrees with Supabase.

Usage:
  python -m coin_cataloguer.repair_collection \
    --collection regular \
    --source-batches regular-1-1,regular-2-2 \
    --album-title "Regular"

  # Add --push-rtdb to also overwrite Firebase RTDB collection_details/{slug}.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from .album_ingest import (
    PROJECT_ROOT,
    audit_collection_items,
    derive_collection_metadata,
    merge_album_files_into_canonical,
    write_enriched_snapshot,
)


def _data_root() -> Path:
    return PROJECT_ROOT / "temp" / "data"


def _firebase_snapshot_path(slug: str) -> Path:
    return PROJECT_ROOT / "backend-support" / "snapshots" / "firebase-archive" / f"{slug}.json"


def _resolve_album_files(slug: str, source_batches: list[str]) -> list[Path]:
    files: list[Path] = []
    for batch in source_batches:
        candidate = _data_root() / f"{batch}.json"
        if candidate.is_file():
            files.append(candidate)
    # Fallback: glob {slug}-*.json so we sweep every regular-1-1, regular-2-2, ...
    if not files:
        files = sorted(_data_root().glob(f"{slug}-*.json"))
    return files


def _push_to_rtdb(*, slug: str, payload: dict) -> None:
    from .main import _init_firebase

    _, database = _init_firebase()
    if not database:
        print("  Skipped RTDB push: Firebase credentials unavailable.")
        return
    database.child("collection_details").child(slug).set(payload)
    print(f"  Pushed merged catalogue to RTDB collection_details/{slug}")


def repair(*, slug: str, source_batches: list[str], album_title: str, push_rtdb: bool) -> dict:
    canonical = _data_root() / f"{slug}.json"
    album_files = _resolve_album_files(slug, source_batches)

    print("=== Repair Collection ===")
    print(f"Slug: {slug}")
    print(f"Album files: {[str(f) for f in album_files]}")
    print(f"Canonical: {canonical}")

    merge_summary = merge_album_files_into_canonical(
        canonical_path=canonical,
        album_files=album_files,
        album_title=album_title,
    )
    print(f"Merged item count: {merge_summary['itemCount']}")

    payload = json.loads(canonical.read_text(encoding="utf-8"))
    items = payload.get("items") or []

    audit = audit_collection_items(items)
    metadata = derive_collection_metadata(items, slug=slug)

    snapshot_path = _firebase_snapshot_path(slug)
    write_enriched_snapshot(
        snapshot_path=snapshot_path,
        slug=slug,
        items=items,
        album_title=album_title,
    )
    print(f"Wrote enriched snapshot: {snapshot_path}")

    # Also enrich the canonical file with culture/periodLabel at root so older
    # consumers that read normalizePairedOutputCatalogue still see it.
    payload["album_title"] = album_title
    payload["culture"] = metadata["culture"]
    payload["periodLabel"] = metadata["periodLabel"]
    payload["description"] = metadata["description"]
    canonical.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    if push_rtdb:
        _push_to_rtdb(slug=slug, payload={"album_title": album_title, "items": items})

    print()
    print("=== Repair Summary ===")
    print(f"Items: {audit['itemCount']}")
    print(f"Priced: {audit['pricedCount']} (missing {audit['missingPrice']})")
    print(f"Culture: {metadata['culture'] or '(none)'}")
    print(f"Period: {metadata['periodLabel'] or '(none)'}")
    print(f"Worth midpoint: ₹{audit['worthMidpoint']:,.0f}")
    print()
    print("NEXT STEP — run the supabase ingest crew so the live UI updates:")
    print(f"  npx tsx frontend/scripts/ingest-collection-crew.ts --collection {slug} --replace")

    return {
        "slug": slug,
        "itemCount": audit["itemCount"],
        "culture": metadata["culture"],
        "periodLabel": metadata["periodLabel"],
        "snapshotPath": str(snapshot_path),
        "canonicalPath": str(canonical),
    }


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Repair {slug}.json + firebase-archive snapshot from existing album files (no Gemini calls)."
    )
    parser.add_argument("--collection", required=True, help="Collection slug (e.g. regular)")
    parser.add_argument(
        "--source-batches",
        default="",
        help="Comma list of album batch slugs (e.g. regular-1-1,regular-2-2). Defaults to globbing {slug}-*.json.",
    )
    parser.add_argument(
        "--album-title",
        default="",
        help="Album title written to canonical JSON. Defaults to titleized slug (e.g. 'Regular').",
    )
    parser.add_argument(
        "--push-rtdb",
        action="store_true",
        help="Overwrite Firebase RTDB collection_details/{slug} with the merged payload.",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    slug = args.collection.strip()
    source_batches = [s.strip() for s in args.source_batches.split(",") if s.strip()]
    album_title = args.album_title.strip() or slug.replace("-", " ").replace("_", " ").title()
    repair(
        slug=slug,
        source_batches=source_batches,
        album_title=album_title,
        push_rtdb=args.push_rtdb,
    )


if __name__ == "__main__":
    main()
