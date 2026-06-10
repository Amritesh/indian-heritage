"""End-to-end orchestrator: ingest one album folder and publish it to the live site.

Single command for the operator to run an album from raw page PNGs all the way
to the live archive UI. Combines:

  1. album_ingest (audit + segmentation + paired analysis + Firebase Storage
     upload + RTDB compatibility write).
  2. repair_collection (merge every album-specific JSON for the slug into the
     canonical {slug}.json + write enriched firebase-archive snapshot with
     derived culture/periodLabel/description).
  3. supabase ingest crew (npx tsx frontend/scripts/ingest-collection-crew.ts)
     so the Supabase-backed UI reflects the new items.

Usage:
  python -m coin_cataloguer.process_album \
    --collection regular \
    --source-batch regular-3-3 \
    --images-root ../temp/backend/data \
    --output-root ../temp/output/regular \
    --skip-pages 1,51 \
    --upload \
    --supabase-sync

Phases the operator can opt into individually:
  --audit-only      : just audit and exit (no Gemini, no writes).
  --dry-run         : run segmentation + analysis, print projected totals,
                      no Firebase writes and no Supabase sync.
  --upload          : do the full Firebase upload (this is the expensive run).
  --no-repair       : skip the local merge + snapshot rewrite step.
  --supabase-sync   : after the above, run the Supabase ingest crew with
                      --replace --collection {slug}. Skipped by default so
                      the operator can review state before pushing live.
"""

from __future__ import annotations

import argparse
import os
import shlex
import subprocess
import sys
from pathlib import Path

from .album_ingest import (
    AlbumIngestConfig,
    PROJECT_ROOT,
    parse_pair_overrides,
    parse_skip_pages,
    run_album_ingest,
)
from .repair_collection import repair


def _run_supabase_sync(slug: str, *, replace: bool) -> int:
    cmd = ["npx", "tsx", "frontend/scripts/ingest-collection-crew.ts", "--collection", slug]
    if replace:
        cmd.append("--replace")
    print()
    print("=== Supabase Ingest Crew ===")
    print("$", " ".join(shlex.quote(part) for part in cmd))
    completed = subprocess.run(cmd, cwd=str(PROJECT_ROOT), check=False)
    return completed.returncode


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="End-to-end album processor: catalog a folder of pages and publish it live."
    )
    parser.add_argument("--collection", required=True, help="Collection slug (e.g. regular)")
    parser.add_argument(
        "--source-batch",
        required=True,
        help="Source album folder slug under --images-root (e.g. regular-3-3)",
    )
    parser.add_argument("--images-root", required=True, help="Root folder containing album folders")
    parser.add_argument("--output-root", required=True, help="Root folder for scan/progress output")
    parser.add_argument(
        "--album-title",
        default="",
        help="Display title written to canonical JSON. Defaults to titleized --collection.",
    )
    parser.add_argument(
        "--skip-pages",
        default="",
        help="Comma-separated page numbers to skip entirely (e.g. posters or title pages).",
    )
    parser.add_argument(
        "--pairs",
        default="",
        help=(
            "Override automatic pairing with a manual pair list, e.g. "
            "'5:6,7:8,9:10,18:19'. Use this when the album's physical layout "
            "doesn't follow simple sequential pairing or when the auto-pairer "
            "yoked pages with mismatched coin counts. Pages not listed here "
            "are skipped from analysis (treated as singles only if you also "
            "list them as 'N:' with no back page)."
        ),
    )

    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--audit-only", action="store_true", help="Audit existing collection data and exit.")
    mode.add_argument("--dry-run", action="store_true", help="Run analysis without uploading.")
    mode.add_argument("--upload", action="store_true", help="Run analysis AND upload to Firebase.")

    parser.add_argument(
        "--no-repair",
        action="store_true",
        help="Skip the post-upload merge + snapshot rewrite step.",
    )
    parser.add_argument(
        "--supabase-sync",
        action="store_true",
        help="After local repair, run the Supabase ingest crew with --replace --collection {slug}.",
    )
    parser.add_argument(
        "--supabase-sync-all",
        action="store_true",
        help=(
            "Deprecated alias for --supabase-sync. Previously re-imported every enabled "
            "collection, which could overwrite other collections if their local snapshots "
            "were stale. Homepage totals refresh live from Supabase, so this flag now "
            "only syncs the current album's collection (same as --supabase-sync)."
        ),
    )
    parser.add_argument(
        "--push-rtdb",
        action="store_true",
        help="During the repair step, also overwrite Firebase RTDB collection_details/{slug}.",
    )
    parser.add_argument(
        "--force-reanalyze",
        action="store_true",
        help=(
            "Bypass the cached paired_output catalogue and re-call Gemini for every pair. "
            "Only use this when source images or the analyzer prompt have changed — "
            "otherwise the dry-run results are reused on --upload at zero token cost."
        ),
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)

    slug = args.collection.strip()
    album_title = args.album_title.strip() or slug.replace("-", " ").replace("_", " ").title()
    skip_pages = parse_skip_pages(args.skip_pages)
    pair_overrides = parse_pair_overrides(args.pairs)

    config = AlbumIngestConfig(
        collection=slug,
        source_batch=args.source_batch,
        skip_pages=skip_pages,
    )

    print("=== process_album orchestrator ===")
    print(f"Collection : {slug}")
    print(f"Album batch: {args.source_batch}")
    print(f"Skip pages : {list(skip_pages) or '(none)'}")
    if args.audit_only:
        print("Mode       : audit-only")
    elif args.dry_run:
        print("Mode       : dry-run")
    elif args.upload:
        print("Mode       : upload")
    else:
        print("Mode       : (none — pass --audit-only / --dry-run / --upload)")

    run_album_ingest(
        images_root=args.images_root,
        output_root=args.output_root,
        config=config,
        audit_only=args.audit_only,
        dry_run=args.dry_run,
        upload=args.upload,
        force_reanalyze=args.force_reanalyze,
        pair_overrides=pair_overrides,
    )

    if args.audit_only or args.dry_run:
        # Nothing was written; repair + supabase sync would be no-ops at best
        # and could overwrite stale data at worst.
        return 0

    if not args.upload:
        print("\nNo write flag supplied; skipping repair + supabase sync.")
        return 0

    if not args.no_repair:
        print()
        repair(
            slug=slug,
            source_batches=[],  # default to globbing {slug}-*.json
            album_title=album_title,
            push_rtdb=args.push_rtdb,
        )

    if args.supabase_sync or args.supabase_sync_all:
        # Note: --supabase-sync-all used to re-import EVERY enabled collection,
        # which corrupted other collections when their local snapshots were
        # missing or stale. Homepage totals are computed live from Supabase
        # queries, so re-importing untouched collections never helped — it
        # only risked overwriting them. Both flags now sync ONLY the current
        # album's collection.
        if args.supabase_sync_all and not args.supabase_sync:
            print(
                "[note] --supabase-sync-all now syncs only the current collection "
                f"({slug}); homepage totals refresh live without touching other collections.",
            )
        rc = _run_supabase_sync(slug, replace=True)
        if rc != 0:
            print(f"Supabase ingest crew exited with code {rc}", file=sys.stderr)
            return rc

    print()
    print("=== Done ===")
    print(f"Live archive: https://indian-heritage-gallery.web.app/collections/{slug}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
