"""CLI wrapper for ingesting regular circulation albums."""

from __future__ import annotations

import argparse

from .album_ingest import AlbumIngestConfig, parse_skip_pages, run_album_ingest


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Audit and ingest paired album pages into the regular collection"
    )
    parser.add_argument("--images-root", required=True, help="Root folder containing album folders")
    parser.add_argument("--output-root", required=True, help="Root folder for scan/progress output")
    parser.add_argument("--collection", default="regular", help="Target collection slug")
    parser.add_argument("--source-batch", default="regular-2-2", help="Source album folder")
    parser.add_argument("--audit-only", action="store_true", help="Only audit existing collection data")
    parser.add_argument("--dry-run", action="store_true", help="Run analysis without uploading")
    parser.add_argument("--upload", action="store_true", help="Upload analyzed items")
    parser.add_argument(
        "--skip-pages",
        default="",
        help="Comma-separated page numbers to skip entirely (e.g. posters, title pages)",
    )
    parser.add_argument(
        "--force-reanalyze",
        action="store_true",
        help="Bypass the cached paired_output catalogue and re-call Gemini for every pair.",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    config = AlbumIngestConfig(
        collection=args.collection,
        source_batch=args.source_batch,
        skip_pages=parse_skip_pages(args.skip_pages),
    )
    run_album_ingest(
        images_root=args.images_root,
        output_root=args.output_root,
        config=config,
        audit_only=args.audit_only,
        dry_run=args.dry_run,
        upload=args.upload,
        force_reanalyze=args.force_reanalyze,
    )


if __name__ == "__main__":
    main()
