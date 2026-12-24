import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useCollection } from '@/entities/collection/hooks/useCollections';
import { useCollectionItems } from '@/entities/item/hooks/useCollectionItems';
import { ItemSort } from '@/entities/item/model/types';
import { CollectionFilters } from '@/features/collection-browser/components/CollectionFilters';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { ImageWithFallback } from '@/shared/ui/ImageWithFallback';
import { ItemGrid } from '@/shared/ui/ItemGrid';
import { ItemSkeletonGrid } from '@/shared/ui/Skeletons';
import { formatCurrency } from '@/shared/lib/formatters';
import type { PhilatelicCatalogueFilters } from '@/shared/lib/philatelicFilters';
import { isMedalsDomain, type MedalCategory } from '@/shared/lib/medalCatalogue';
import { readMedalPriceReference } from '@/shared/lib/medalValuation';

export function CollectionDetailPage() {
  const { slug = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    data: collection,
    isLoading: isCollectionLoading,
    isError: isCollectionError,
    error: collectionError,
    refetch: refetchCollection,
  } = useCollection(slug);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ItemSort>('featured');
  const debouncedSearch = useDebouncedValue(search);
  const activeTag = searchParams.get('tag') ?? '';
  const [stampFilterState, setStampFilterState] = useState<{ slug: string; value: PhilatelicCatalogueFilters }>({ slug, value: {} });
  const stampFilters = stampFilterState.slug === slug ? stampFilterState.value : {};
  const isMedals = isMedalsDomain(collection);
  const [medalFilterState, setMedalFilterState] = useState<{ slug: string; value: MedalCategory | '' }>({ slug, value: '' });
  const medalCategory = medalFilterState.slug === slug ? medalFilterState.value : '';
  const isPhilatelic = ['stamps', 'philately'].includes(collection?.domainSlug ?? '') || ['stamps', 'philately'].includes(collection?.domainId ?? '');

  const {
    data,
    isLoading: isItemsLoading,
    isError: isItemsError,
    error: itemsError,
    refetch: refetchItems,
    fetchNextPage,
    isFetchingNextPage,
  } = useCollectionItems({
    collectionSlug: slug,
    search: debouncedSearch,
    sort,
    tag: activeTag,
    philatelicFilters: isPhilatelic ? stampFilters : undefined,
    medalCategory: isMedals ? medalCategory || undefined : undefined,
  });

  const items = data?.items ?? [];
  const medalReferenceCount = isMedals ? items.filter(item => readMedalPriceReference(item.attributes)).length : 0;
  const hasMore = data?.hasMore ?? false;
  const totalLoaded = data?.totalLoaded ?? 0;
  const totalMatches = data?.totalMatches ?? collection?.itemCount ?? 0;
  const hasActiveFilters = Boolean(activeTag || debouncedSearch.trim() || (isMedals && medalCategory) || (isPhilatelic && Object.values(stampFilters).some(Boolean)));

  const worthLabel = formatCurrency(collection?.estimatedWorth);

  if (isCollectionLoading) {
    return (
      <div className="page-shell">
        <ItemSkeletonGrid count={3} />
      </div>
    );
  }

  if (isCollectionError) {
    return (
      <div className="page-shell">
        <ErrorState error={collectionError} onRetry={() => { void refetchCollection(); }} />
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="page-shell">
        <EmptyState
          title="Collection not found"
          description="This collection either has not been imported yet or is not enabled for public display."
          actionLabel="Back to collections"
          actionTo="/collections"
          icon="folder_off"
        />
      </div>
    );
  }

  return (
    <div className="page-shell">
      {/* Collection Hero */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-0 items-center bg-surface-container-low rounded-xl overflow-hidden min-h-[350px] mb-12">
        <div className="md:col-span-7 h-full relative min-h-[250px] bg-surface-container-lowest">
          <ImageWithFallback
            src={collection.heroImage}
            alt={collection.name}
            objectFit="contain"
            className="p-6"
            wrapperClassName={isMedals ? 'h-[250px] md:h-[350px]' : 'min-h-[250px] md:min-h-[350px]'}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-surface-container-low md:block hidden" />
        </div>
        <div className="md:col-span-5 p-8 md:p-10 space-y-6">
          <nav className="flex items-center gap-2">
            <Link
              to={isPhilatelic ? '/domains/stamps' : isMedals ? '/domains/medals-tokens' : '/collections'}
              className="font-label text-[10px] font-bold uppercase tracking-widest text-outline hover:text-primary transition-colors"
            >
              {isPhilatelic ? 'Stamps' : isMedals ? 'Medals & Tokens' : 'Collections'}
            </Link>
            <span className="material-symbols-outlined text-xs text-outline">chevron_right</span>
            <span className="font-label text-[10px] font-bold uppercase tracking-widest text-primary">
              {isMedals ? 'Volume IV' : collection.name}
            </span>
          </nav>
          <div>
            {collection.heroEyebrow && (
              <span className="eyebrow">{collection.heroEyebrow}</span>
            )}
            <h1 className="mt-2 font-headline text-3xl md:text-4xl font-bold leading-tight text-on-surface">
              {isMedals ? collection.displayName.replace(/\s*\(Public Draft\)\s*$/, '') : collection.displayName}
            </h1>
          </div>
          <p className="text-on-surface-variant leading-relaxed">{isMedals ? 'Medals, memorials and tokens from the album, organised by source-reported classification. Open a record for inscriptions and supporting evidence.' : collection.longDescription}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-outline-variant/20">
            <div>
              <div className="metadata-label">Culture</div>
              <div className="mt-1 text-sm font-semibold">{collection.culture || '—'}</div>
            </div>
            <div>
              <div className="metadata-label">Period</div>
              <div className="mt-1 text-sm font-semibold">{collection.periodLabel || '—'}</div>
            </div>
            <div>
              <div className="metadata-label">{isPhilatelic || isMedals ? 'Draft records' : 'Items'}</div>
              <div className="mt-1 text-sm font-semibold tabular-nums">{collection.itemCount.toLocaleString()}</div>
            </div>
            {isMedals && !worthLabel && (
              <div>
                <div className="metadata-label">Valuation</div>
                <div className="mt-1 text-sm font-semibold text-on-surface-variant">Valuation pending</div>
              </div>
            )}
            {!isPhilatelic && worthLabel && (
              <div>
                <div className="metadata-label">Est. Worth</div>
                <div className="mt-1 text-sm font-semibold text-primary">{worthLabel}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {isPhilatelic && <section className="mb-6"><h2 className="font-headline text-2xl font-bold">Cropped draft records</h2><p className="text-on-surface-variant">Single-crop drafts and group crops awaiting separation are provisional records, not a complete individually researched stamp catalogue. Source pages are retained below as secondary evidence; identities and valuations are not certified.</p></section>}
      {isMedals && <section className="mb-6 space-y-3">
        <h2 className="font-headline text-2xl font-bold">Album catalogue</h2>
        <p className="text-sm text-on-surface-variant">Source-reported records · not authenticated. Prices await comparable sales research.</p>
        {medalReferenceCount > 0 && <p className="text-sm text-on-surface-variant">{medalReferenceCount} loaded draft records have price references</p>}
        <p className="text-sm text-on-surface-variant">Reference prices are not specimen valuations and are not summed into an album value or included in supported totals.</p>
        <details className="rounded-lg border border-outline-variant/20 p-4 text-sm text-on-surface-variant">
          <summary className="cursor-pointer font-semibold text-on-surface">Catalogue status &amp; source coverage</summary>
          <p className="mt-3 leading-relaxed">{collection.longDescription}</p>
          <p className="mt-3 leading-relaxed">Geometry and authenticity are unreviewed. Catalogue observations are provisional; source evidence and uncertainty are retained in each record. Records remain unpriced without supporting sales evidence. Photographed faces are not confirmed individual specimens and must not be valued twice.</p>
        </details>
      </section>}
      {/* Filters and Items */}
      <CollectionFilters
        medalCategory={isMedals ? medalCategory : undefined}
        onMedalCategoryChange={value => setMedalFilterState({ slug, value })}
        searchValue={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        philatelicFilters={isPhilatelic ? stampFilters : undefined}
        onPhilatelicFiltersChange={value => setStampFilterState({ slug, value })}
      />
      {activeTag && (
        <div className="mb-6 flex items-center gap-3">
          <span className="metadata-label">Filtered tag</span>
          <button
            className="archival-chip"
            onClick={() => {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete('tag');
              setSearchParams(nextParams);
            }}
          >
            {activeTag}
            <span className="material-symbols-outlined text-[14px] ml-2">close</span>
          </button>
        </div>
      )}

      {isItemsLoading && <ItemSkeletonGrid />}
      {isItemsError && <ErrorState error={itemsError} onRetry={() => { void refetchItems(); }} />}

      {items.length > 0 && (
        <>
          <ItemGrid
            items={items}
            tagHrefBuilder={(tag) => `/collections/${slug}?tag=${encodeURIComponent(tag)}`}
          />

          {/* Pagination footer */}
          <div className="mt-10 flex flex-col items-center gap-4">
            <p className="text-sm text-on-surface-variant">
              Showing <span className="font-semibold text-on-surface">{totalLoaded}</span> of{' '}
              <span className="font-semibold text-on-surface">{totalMatches}</span> {isPhilatelic || isMedals ? 'draft records' : 'artifacts'}
              {hasActiveFilters && totalMatches !== collection.itemCount ? (
                <>
                  {' '}from a collection of{' '}
                  <span className="font-semibold text-on-surface">{collection.itemCount}</span>
                </>
              ) : null}
            </p>

            {hasMore && (
              <button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="btn-secondary disabled:opacity-50"
              >
                {isFetchingNextPage ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-lg">progress_activity</span>
                    Loading more…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg">expand_more</span>
                    Load more {isPhilatelic || isMedals ? 'draft records' : 'artifacts'}
                  </>
                )}
              </button>
            )}

            {!hasMore && totalLoaded > 0 && (
              <p className="text-xs text-outline uppercase tracking-wider font-label">
                ── All {totalLoaded} {isPhilatelic ? 'matching draft records' : 'artifacts'} loaded ──
              </p>
            )}
          </div>
        </>
      )}

      {isPhilatelic && Boolean(collection.sourceMedia?.length) && (
        <details className="mt-10 mb-10" aria-labelledby="album-source-pages">
          <summary id="album-source-pages" className="font-headline text-xl font-bold mb-3 cursor-pointer">Album source pages — secondary evidence</summary>
          <p className="text-on-surface-variant mb-4">Source evidence retained for review. These pages do not establish certified stamp identities or valuations.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {collection.sourceMedia?.map((media, index) => (
              <figure key={media.storagePath || media.downloadUrl} className="bg-surface-container-low rounded-xl p-4">
                <a href={media.downloadUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open source page ${index + 1}`}>
                  <ImageWithFallback src={media.downloadUrl} alt={media.alt || `Album source page ${index + 1}`} objectFit="contain" wrapperClassName="h-64" />
                </a>
                <figcaption className="text-sm text-on-surface-variant mt-3">{media.caption || media.alt || `Source page ${index + 1} — identity unverified`}</figcaption>
              </figure>
            ))}
          </div>
        </details>
      )}

      {!isItemsLoading && !isItemsError && items.length === 0 && (
        <EmptyState
          title={isPhilatelic ? 'No matching draft records' : 'No matching artifacts'}
          description="Try clearing the current search or material filter to reveal the full collection."
          icon="search_off"
        />
      )}
    </div>
  );
}
