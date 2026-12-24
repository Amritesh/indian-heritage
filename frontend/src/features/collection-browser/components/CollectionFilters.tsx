import { ChangeEvent } from 'react';
import { ItemSort } from '@/entities/item/model/types';
import type { PhilatelicCatalogueFilters } from '@/shared/lib/philatelicFilters';
import type { MedalCategory } from '@/shared/lib/medalCatalogue';

type CollectionFiltersProps = {
  medalCategory?: MedalCategory | '';
  onMedalCategoryChange?: (value: MedalCategory | '') => void;
  philatelicFilters?: PhilatelicCatalogueFilters;
  onPhilatelicFiltersChange?: (value: PhilatelicCatalogueFilters) => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  sort: ItemSort;
  onSortChange: (value: ItemSort) => void;
};

export function CollectionFilters({
  searchValue,
  onSearchChange,
  sort,
  onSortChange,
  philatelicFilters,
  onPhilatelicFiltersChange,
  medalCategory,
  onMedalCategoryChange,
}: CollectionFiltersProps) {
  return (
    <div className="bg-surface-container-low p-5 rounded-xl mb-8 grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
      <div className="flex items-center gap-3 bg-surface-container-lowest rounded-lg px-4 py-2 border border-outline-variant/10">
        <span aria-hidden="true" className="material-symbols-outlined text-outline text-xl">search</span>
        <input
          aria-label={philatelicFilters ? 'Search stamps and metadata' : medalCategory !== undefined ? 'Search medals and catalogue observations' : 'Search within this collection'}
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={philatelicFilters ? 'Search stamps and metadata...' : medalCategory !== undefined ? 'Search issuer, event, year, ribbon or inscriptions...' : 'Search within this collection...'}
          className="min-w-0 w-full bg-transparent border-none focus:ring-0 text-base font-body placeholder:text-outline/60 p-0"
          type="search"
        />
      </div>

      <label className="space-y-2">
        <span className="metadata-label">Sort by</span>
        <select
          value={sort}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => onSortChange(event.target.value as ItemSort)}
          className="w-full bg-surface-container-lowest border border-outline-variant/10 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary/20"
        >
          <option value="featured">Catalog order</option>
          <option value="title">Title A-Z</option>
          <option value="year_asc">Year (oldest first)</option>
          <option value="year_desc">Year (newest first)</option>
          <option value="price_asc">Price (low to high)</option>
          <option value="price_desc">Price (high to low)</option>
          <option value="denomination_asc">Denomination (low to high)</option>
          <option value="recent">Recently imported</option>
        </select>
      </label>
      {medalCategory !== undefined && onMedalCategoryChange && (
        <label className="space-y-2 lg:col-span-2">
          <span className="metadata-label">Classification</span>
          <select className="w-full rounded-lg" value={medalCategory} onChange={event => onMedalCategoryChange(event.target.value as MedalCategory | '')}>
            <option value="">All classifications</option><option value="medal">Medals</option><option value="token">Tokens</option><option value="memorial">Memorials</option>
          </select>
        </label>
      )}
      {philatelicFilters && onPhilatelicFiltersChange && (
        <fieldset className="lg:col-span-2 grid gap-4 sm:grid-cols-3">
          <legend className="metadata-label mb-3">Stamp filters</legend>
          {([
            ['denomination', 'Denomination'], ['theme', 'Theme'], ['type', 'Observed type'], ['condition', 'Observed condition'], ['issueYear', 'Issue year'],
          ] as const).map(([key, label]) => (
            <label key={key} className="space-y-2">
              <span className="metadata-label">{label}</span>
              <input type={key === 'issueYear' ? 'number' : 'text'} className="w-full rounded-lg" value={philatelicFilters[key] ?? ''}
                onChange={event => onPhilatelicFiltersChange({ ...philatelicFilters, [key]: key === 'issueYear' ? (event.target.value ? Number(event.target.value) : undefined) : event.target.value })} />
            </label>
          ))}
          <label className="space-y-2">
            <span className="metadata-label">Price status</span>
            <select className="w-full rounded-lg" value={philatelicFilters.priceStatus ?? ''} onChange={event => onPhilatelicFiltersChange({ ...philatelicFilters, priceStatus: (event.target.value || undefined) as PhilatelicCatalogueFilters['priceStatus'] })}>
              <option value="">All statuses</option>
              <option value="supported">Supported estimate</option>
              <option value="asking">Asking price only</option>
              <option value="unpriced">Unpriced</option>
              <option value="unsupported">Unsupported estimate</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={philatelicFilters.includeCandidateDates ?? false} onChange={event => onPhilatelicFiltersChange({ ...philatelicFilters, includeCandidateDates: event.target.checked })} />
            Include candidate dates (unconfirmed)
          </label>
        </fieldset>
      )}
    </div>
  );
}
