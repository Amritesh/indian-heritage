import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getDomainItemsFromSupabase } from '@/entities/item/api/itemService.supabase';
import { sortItems } from '@/entities/item/api/itemService';
import type { ItemSort } from '@/entities/item/model/types';
import { filterPhilatelicCatalogue, type PhilatelicCatalogueFilters } from '@/shared/lib/philatelicFilters';
import { CollectionFilters } from '@/features/collection-browser/components/CollectionFilters';
import { ItemCard } from '@/shared/ui/ItemCard';
import { ErrorState } from '@/shared/ui/ErrorState';
import { summarizeStampDrafts } from '@/shared/lib/stampDrafts';

export function StampDomainPage() {
  const [filters, setFilters] = useState<PhilatelicCatalogueFilters>({});
  const [album, setAlbum] = useState('');
  const [sort, setSort] = useState<ItemSort>('featured');
  const [limit, setLimit] = useState(24);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['domain-items', 'stamps'], queryFn: () => getDomainItemsFromSupabase('stamps') });
  const rows = data ?? [];
  const albums = [...new Map(rows.map(item => [item.collectionId, { slug: item.collectionSlug, title: item.collectionName }])).entries()];
  const matches = new Set(filterPhilatelicCatalogue(rows.map(item => ({ ...item, canonical_id: item.canonicalId })), filters, rows.flatMap(item => item.philatelicProfile ? [item.philatelicProfile] : [])).map(item => item.id));
  const visible = sortItems(rows.filter(item => matches.has(item.id) && (!album || item.collectionId === album)), sort);
  const draftCounts = summarizeStampDrafts(visible);
  const update = (value: PhilatelicCatalogueFilters) => { setFilters(value); setLimit(24); };
  return <div className="page-shell">
    <h1 className="font-headline text-4xl mb-4">Indian stamps</h1>
    <p className="mb-6 text-on-surface-variant">Browse cropped draft records across published albums, not a complete or individually researched stamp catalogue. Single-crop candidates and groups awaiting separation are distinct. Condition, type and theme are observations; candidate dates and values are unconfirmed.</p>
    <label className="block mb-4">Album <select className="rounded-lg ml-3" value={album} onChange={event => { setAlbum(event.target.value); setLimit(24); }}><option value="">All albums</option>{albums.map(([id, value]) => <option key={id} value={id}>{value.title}</option>)}</select></label>
    <CollectionFilters searchValue={filters.search ?? ''} onSearchChange={search => update({ ...filters, search })} sort={sort} onSortChange={setSort} philatelicFilters={filters} onPhilatelicFiltersChange={update} />
    <div className="flex flex-wrap gap-4 mb-6">{albums.map(([id, value]) => <Link key={id} className="text-primary underline" to={`/collections/${value.slug}`}>{value.title}</Link>)}</div>
    {isLoading && <p>Loading draft records…</p>}
    {error && <ErrorState error={error} onRetry={() => { void refetch(); }} />}
    {data && <><p className="mb-4" role="status">{visible.length} matching draft records · {rows.length} records across all albums · {draftCounts.single} single-crop drafts · {draftCounts.group} groups pending separation · {draftCounts.uncertain} uncertain crops</p><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{visible.slice(0, limit).map(item => <ItemCard key={item.id} item={item} />)}</div>{visible.length > limit && <button className="mt-6 rounded-lg border px-6 py-3" onClick={() => setLimit(value => value + 24)}>Load more</button>}</>}
  </div>;
}
