import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCollections } from '@/entities/collection/hooks/useCollections';
import { CollectionCard } from '@/shared/ui/CollectionCard';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { CollectionSkeletonGrid } from '@/shared/ui/Skeletons';

export function CollectionsPage() {
  const { data, isLoading, isError, error } = useCollections();
  const [term, setTerm] = useState('');
  const [domain, setDomain] = useState('all');
  const domains = [...new Map((data ?? []).filter(collection => collection.domainSlug)
    .map(collection => [collection.domainSlug!, collection.domainName || collection.domainSlug!])).entries()];
  const query = term.trim().toLocaleLowerCase();
  const filtered = (data ?? []).filter(collection =>
    (domain === 'all' || collection.domainSlug === domain) &&
    [collection.displayName, collection.description, collection.periodLabel, collection.domainName]
      .some(value => value?.toLocaleLowerCase().includes(query)));

  return (
    <div className="page-shell">
      <section className="collection-intro">
        <p className="eyebrow-muted mb-4">Explore the archive</p>
        <h1 className="font-headline text-4xl md:text-6xl text-on-surface tracking-tight">Many objects.<br /><span className="italic text-primary">Many histories.</span></h1>
        <p className="max-w-2xl mt-6 text-on-surface-variant text-lg leading-relaxed">Browse the collections, from coins to stamp albums. Photographs, source pages, and recorded details bring each collection into view.</p>
        <Link to="/domains/stamps" className="inline-flex items-center gap-2 text-primary mt-6 text-sm underline underline-offset-4">Explore all stamp albums <span aria-hidden="true">→</span></Link>
      </section>
      <section className="collection-toolbar" aria-label="Collection filters">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-headline text-2xl text-on-surface">Collections</h2>
          <div className="collection-search">
            <span className="material-symbols-outlined text-outline" aria-hidden="true">search</span>
            <input type="search" aria-label="Find a collection" placeholder="Find a collection…" value={term} onChange={event => setTerm(event.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-5" aria-label="Collection domains">
          <button className="collection-filter" aria-pressed={domain === 'all'} onClick={() => setDomain('all')}>All collections {data ? `(${data.length})` : ''}</button>
          {domains.map(([slug, name]) => <button key={slug} className="collection-filter" aria-pressed={domain === slug} onClick={() => setDomain(slug)}>{name}</button>)}
        </div>
        {data && <p className="mt-4 text-xs text-outline" role="status">Showing {filtered.length} of {data.length} collections</p>}
      </section>
      {isLoading && <CollectionSkeletonGrid />}
      {isError && <ErrorState error={error} />}
      {data && filtered.length > 0 && <div className="grid gap-6 md:grid-cols-2">{filtered.map(collection => <CollectionCard key={collection.id} collection={collection} />)}</div>}
      {data && filtered.length === 0 && <div className="text-center"><EmptyState title="No matching collections" description="Try another name, era, or collection type." icon="search" /><button className="btn-ghost" onClick={() => { setTerm(''); setDomain('all'); }}>Reset filters</button></div>}
    </div>
  );
}
