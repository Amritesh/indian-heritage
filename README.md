# Indian Heritage Gallery

Firebase-first archive frontend for the British and Mughals collections. Runtime reads come from Firestore; the legacy source APIs are used only by the import/sync pipeline.

## Local Dev

From the repo root:

```bash
npm install
npm run firebase:env
npm run dev
```

`npm run firebase:env` writes [`frontend/.env.example`](/Users/amritesh/Desktop/code/AHG/frontend/.env.example)-compatible runtime config into a local `frontend/.env` file using the Firebase project in [`/.firebaserc`](/Users/amritesh/Desktop/code/AHG/.firebaserc). That file is gitignored.

## Import Data

The importer is idempotent and safe to rerun. It upserts stable top-level documents into:

- `collections/{collectionId}`
- `items/{itemId}`

Run one of:

```bash
npm run import:collections
npm run import:british
npm run import:mughals
```

The script fetches the source APIs once, validates payloads with zod, normalizes them, writes to Firestore, and stores a debug snapshot under [`backend-support/snapshots`](/Users/amritesh/Desktop/code/AHG/backend-support/snapshots).

## Deploy

From the repo root:

```bash
npm install
npm run firebase:env
npm run build
firebase deploy
```

If you prefer the repo-local CLI:

```bash
npm run deploy:firebase
```

Firebase Hosting deploys [`frontend/dist`](/Users/amritesh/Desktop/code/AHG/frontend/dist), rewrites all routes to `index.html` for SPA routing, and also publishes:

- [`firebase.json`](/Users/amritesh/Desktop/code/AHG/firebase.json)
- [`firestore.rules`](/Users/amritesh/Desktop/code/AHG/firestore.rules)
- [`firestore.indexes.json`](/Users/amritesh/Desktop/code/AHG/firestore.indexes.json)
- [`storage.rules`](/Users/amritesh/Desktop/code/AHG/storage.rules)

## Coin Cataloguer (CrewAI Pipeline)

The cataloguer uses three AI agents in sequence to process a coin album page and sync it to Firestore.

### Setup

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env   # add GEMINI_API_KEY and SERPER_API_KEY
```

### Full Pipeline — All Three Tools in Order

```bash
# From repo root
cd backend

# Tool 1 — segment_coins: detect and crop individual coins from a page image
# Tool 2 — analyze_coin:  identify each coin and produce a full catalogue entry
# Tool 3 — sync_collection_stats: push updated itemCount, materials, worth,
#           sortYear, and estimatedPriceAvg to Firestore
python -m coin_cataloguer.main \
  --image /path/to/temp/images/mughals-1-1/page-25.png \
  --collection mughals \
  --output /path/to/temp/output \
  --upload
```

The crew runs the three steps sequentially. `--upload` triggers the Firebase image upload (Tool 2 output) and the stats sync (Tool 3) automatically.

### Paired-Page Processing (obverse + reverse)

```bash
python -m coin_cataloguer.process_pairs \
  --collection mughals \
  --base-dir /path/to/temp/images/mughals-1-1 \
  --pairs "1:2,3:4,5:6" \
  --upload
```

After `process_pairs` adds new items, run the stats sync separately:

```bash
node backend/scripts/importToFirestore.js --collection mughals
```

### Reusable Album Ingest (auto-paired pages)

Use this when an album folder should be ingested in sequence without manually
listing page pairs. Empty pages are skipped, remaining coin-bearing pages are
paired in order, and the second page in each pair is matched right-to-left.

The detector is instructed to **only** count physical coin specimens mounted
in holders, flips, pockets, or 2x2 cardboard mounts. Photographs, prints,
illustrations, posters, and title pages of coins are ignored. If a page is a
poster or intro spread, the detector is asked to return zero coins, so it falls
through to the empty-page skip list automatically.

For pages where the model still misclassifies (or pages you know up front are
posters/title pages), pass `--skip-pages` with a comma-separated list of page
numbers to bypass them entirely — no Gemini call is made for those pages.

Page-level segmentation is **cached** per page: each scan dir under
`{output-root}/page_scan/{album}/page-NN/` writes a `segmentation.json` next to
its coin crops. On a rerun, if the JSON exists, references the same source
image, and all referenced crop files are still on disk, the cached bounding
boxes are reused and Gemini is not called for that page. The Paired Analysis
phase reuses the same scan dirs as its segmentation source, so each page is
segmented at most once across discovery and analysis.

```bash
cd backend

# Audit current regular data only
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --audit-only

# Run visible CrewAI segmentation/analysis without upload, skipping known posters
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --skip-pages 1,51 \
  --dry-run

# Upload analyzed regular-2-2 items into the canonical regular collection
python -m coin_cataloguer.regular_ingest \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --skip-pages 1,51 \
  --upload
```

To force a fresh segmentation for a single page, delete that page's scan dir
under `{output-root}/page_scan/{album}/page-NN/` (or just its
`segmentation.json`) before rerunning.

The shared implementation lives in `coin_cataloguer.album_ingest`, so future
album wrappers can reuse the same audit, page discovery, pairing, totals,
skip-list, and segmentation-cache logic with a different `--collection` and
`--source-batch`.

### One-Shot Album Processor (recommended)

`process_album` wraps audit + segmentation + analysis + Firebase upload + the
local repair step + the Supabase ingest crew, so a single command takes a raw
album folder all the way to the live site.

```bash
cd backend

# Process regular-3-3 end-to-end and publish to /collections/regular
python -m coin_cataloguer.process_album \
  --collection regular \
  --source-batch regular-3-3 \
  --images-root ../temp/backend/data \
  --output-root ../temp/output/regular \
  --skip-pages 1,51 \
  --upload \
  --supabase-sync
```

`--audit-only` and `--dry-run` short-circuit before any writes; `--upload`
without `--supabase-sync` does Firebase + local repair but stops before the
Supabase push so you can review state. `--push-rtdb` additionally overwrites
Firebase RTDB `collection_details/{slug}` with the merged catalogue (legacy
compatibility bridge).

### DB Audit (read-only, no Gemini)

`audit_db` runs the same derivation logic the Supabase ingest pipeline uses
against every snapshot under `backend-support/snapshots/firebase-archive/`,
plus any `temp/data/*.json` that maps to a published collection. It surfaces:
empty `culture` / `periodLabel`, items with no parsable price, missing
`ruler_or_issuer` (breaks entity / search / tag chain), missing
`denomination` (breaks tag generation), missing image storage path
(blank gallery card), placeholder `Item on Page N` rows, duplicate item ids
within a snapshot, and `displayName` cross-leaks (e.g. `regular` showing
"Early Coinage").

```bash
cd backend

# Audit every published collection
python -m coin_cataloguer.audit_db

# Audit one collection
python -m coin_cataloguer.audit_db --collection regular

# Include temp/data drafts that haven't been promoted to firebase-archive yet
python -m coin_cataloguer.audit_db --include-drafts

# Machine-readable
python -m coin_cataloguer.audit_db --json > audit.json
```

For Supabase-vs-snapshot row-count drift use the existing TypeScript verifier:

```bash
npx tsx frontend/scripts/verify-supabase-migration.ts
```

### Repair-Only (no Gemini calls)

When item-level data is already correct on disk but the live site shows the
wrong period, culture, item count, or display name, run the repair tool. It
merges every `{slug}-*.json` plus the canonical `{slug}.json`, drops
"Item on Page N" placeholder stubs, and rewrites
`backend-support/snapshots/firebase-archive/{slug}.json` with derived
`displayName`, `culture`, and `periodLabel`. No Gemini calls are made.

```bash
cd backend
python -m coin_cataloguer.repair_collection \
  --collection regular \
  --source-batches regular-1-1,regular-2-2 \
  --album-title "Regular"

# then push the repaired snapshot to Supabase
cd ..
npx tsx frontend/scripts/ingest-collection-crew.ts --collection regular --replace
```

### Sync Stats Only (after manual data edits)

```bash
node backend/scripts/importToFirestore.js --collection mughals
node backend/scripts/importToFirestore.js --collection british
node backend/scripts/importToFirestore.js   # both collections
```

## Data Model

Top-level `items` are intentional so item lookup, search, and future collections stay generic. Current indexed query patterns cover:

- enabled collections ordered by `sortOrder`
- published items by `collectionSlug`
- collection filtering by `materials`
- title, page, and imported-date sorting

## Supabase Ingestion (CrewAI-style)

The new Supabase-backed ingestion pipeline is organized into agents and tasks for robustness and idempotency.

### Ingest one collection
```bash
npx tsx frontend/scripts/ingest-collection-crew.ts mughals
```

### Reprocess and Verify all collections
```bash
npx tsx frontend/scripts/reprocess-supabase-periods.ts
```

### How it works:
1. **Collection Discovery Agent**: Finds source snapshots in `backend-support/snapshots`.
2. **Metadata Normalization Agent**: Derives machine-sortable chronology (BC/AD) and deterministic sort titles.
3. **Supabase Sync Agent**: Performs idempotent upserts. Shared entities like `tags` and `conceptual_items` are correctly handled without 409 conflicts.
4. **Verification Agent**: Ensures data integrity and correct sorting.

- app loads with Firebase web config from `frontend/.env`
- `/collections` shows British and Mughals from Firestore
- `/items/:itemId` renders item details from Firestore
- importer can be rerun without duplicate corruption because item ids are stable
- `firebase deploy` publishes hosting, rules, storage rules, and indexes together
