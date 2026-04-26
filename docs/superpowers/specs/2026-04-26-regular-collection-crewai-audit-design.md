# Regular Collection CrewAI Audit And Ingest Design

## Context

The archive currently has enriched `regular`/`regular-1-1` data and placeholder-only `regular-2-2` data. The enriched `regular-1-1` snapshot contains 357 items with metadata fields such as denomination, ruler or issuer, mint, material, condition, weight estimate, and `estimated_price_inr`. The `regular-2-2` snapshot contains 51 placeholder page records without item-level coin metadata or price fields.

Existing Python CrewAI tooling already segments album pages, analyzes stitched obverse/reverse crops, supports right-to-left reverse-page matching, uploads through the Firebase-compatible bridge, and writes transitional JSON under `temp/data`. Existing TypeScript Supabase ingestion turns normalized snapshots into archive payloads and summary views handle public totals.

## Goals

- Add a terminal-friendly CrewAI automation for the regular collection.
- Audit the current `regular` data before any ingestion work.
- Estimate current collection worth from item-level price ranges and show coverage gaps.
- Ingest `regular-2-2` without manually supplying page numbers.
- Pair pages sequentially: the first coin-bearing page is paired with the next coin-bearing page.
- Match front-page coins left-to-right with reverse-page coins right-to-left on the paired page.
- Merge `regular-2-2` output into the canonical `regular` collection instead of creating a separate public collection.
- Produce final collection totals after ingestion so the operator can verify counts and worth.
- Keep the first runs safe by supporting audit-only and dry-run modes.

## Non-Goals

- Do not change the public collection slug. The public target remains `regular`.
- Do not hard-code exact `regular-2-2` page pairs.
- Do not deploy automatically.
- Do not replace Supabase summary views; they already compute totals from item/profile rows.
- Do not require the operator to use a hidden background process. The workflow should be visible in the terminal.

## Approach

Add a Python module, `coin_cataloguer.regular_ingest`, that orchestrates four tasks:

1. **Audit Agent**
   - Reads the existing regular data from `temp/data/regular-1-1.json` and `temp/data/regular.json` when present.
   - Counts items, priced items, missing price, missing ruler/issuer, missing mint, missing denomination, missing material, and placeholder titles.
   - Parses `estimated_price_inr` with the same rules used by the archive import path where possible.
   - Reports min, max, and midpoint worth totals.

2. **Page Discovery Agent**
   - Scans `--images-root/regular-2-2` for `page-*.png`.
   - Runs segmentation page-by-page.
   - Treats pages with zero detected coins as non-coin pages and skips them.
   - Builds sequential pairs from remaining coin-bearing pages.
   - If there is an odd final coin-bearing page, processes it as a single page and marks it in the report.

3. **Paired Analysis Agent**
   - Reuses the existing paired-page analyzer from `process_pairs`.
   - Applies reverse-page right-to-left matching for every `regular-2-2` pair.
   - Preserves source metadata: `source_batch=regular-2-2`, `source_page_path=page-N-M`, and `ingestion_mode=paired-pages`.
   - Writes combined output under `regular-2-2/paired_output/catalogue_all.json`.

4. **Merge And Totals Agent**
   - In dry-run mode, reports how many new items would be added and what totals would become.
   - In upload mode, writes through the existing Firebase-compatible upload bridge using collection slug `regular`.
   - Does not clear the existing regular collection unless an explicit destructive flag is later added and confirmed.
   - Materializes or updates the canonical `regular` archive snapshot so Supabase ingestion can import the merged collection.
   - Prints final totals: item count, priced count, missing-field counts, min worth, max worth, and midpoint worth.

## CLI

The command should support:

```bash
cd /Users/amritesh/Desktop/code/AHG/backend
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --audit-only
```

And for a visible full run:

```bash
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --dry-run
```

When ready to write:

```bash
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --upload
```

Flags:

- `--audit-only`: only audit existing regular data and exit.
- `--dry-run`: segment/analyze and report without uploading or rewriting collection data.
- `--upload`: upload new items and update local transitional data.
- `--source-batch regular-2-2`: optional override for the source album folder.
- `--collection regular`: optional override for the target collection slug.

## Data Flow

```mermaid
flowchart TD
    A["Existing regular data"] --> B["Audit Agent"]
    C["regular-2-2 page images"] --> D["Page Discovery Agent"]
    D --> E["Sequential page pairs"]
    E --> F["Paired Analysis Agent"]
    F --> G["catalogue_all.json"]
    B --> H["Merge And Totals Agent"]
    G --> H
    H --> I["temp/data/regular.json"]
    H --> J["backend-support/snapshots/firebase-archive/regular.json"]
```

## Error Handling

- Missing `GEMINI_API_KEY` should fail early unless `--audit-only` is used.
- Missing source folder should fail with the resolved path.
- Segmentation failures should mark the page failed and continue only when the error is isolated to that page.
- Empty pages should be skipped and listed in the page discovery report.
- Odd unpaired coin-bearing pages should be processed as single-page entries and reported.
- Upload failure should leave existing local data unchanged where practical and report the failed pair.

## Testing

Tests should cover:

- Regular audit totals from representative metadata and price strings.
- Missing-field counts for price, ruler, mint, denomination, and material.
- Sequential pairing over detected coin-bearing pages while skipping empty pages.
- Odd final page behavior.
- CLI mode behavior for `--audit-only`, `--dry-run`, and `--upload`.
- Merge behavior keeps target collection slug as `regular` and source batch as `regular-2-2`.

## Operator Workflow

The operator can first run `--audit-only` to understand current data quality. Then they can run `--dry-run` in the VS Code terminal to watch segmentation, pairing, analysis, and totals without writing. When the output looks right, they can rerun with `--upload`, then run the existing Supabase ingestion command for `regular` if live archive rows need to be refreshed.
