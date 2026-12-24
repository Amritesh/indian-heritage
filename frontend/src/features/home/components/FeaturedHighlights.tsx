import { Link } from 'react-router-dom';
import { useCollections } from '@/entities/collection/hooks/useCollections';
import { CollectionSkeletonGrid } from '@/shared/ui/Skeletons';
import { CollectionCard } from '@/shared/ui/CollectionCard';
import { ErrorState } from '@/shared/ui/ErrorState';
import { SectionHeader } from '@/shared/ui/SectionHeader';

export function FeaturedHighlights() {
  const { data, isLoading, isError, error } = useCollections();

  return (
    <section className="page-shell">
      <SectionHeader
        eyebrow="Featured Collections"
        title="Find your way into the collection"
        description="Explore coins, stamp albums, and other collected objects through their photographs and catalogue records."
        action={
          <Link to="/collections" className="btn-ghost flex items-center gap-2">
            Browse all
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </Link>
        }
      />

      {isLoading && <CollectionSkeletonGrid />}
      {isError && <ErrorState message={(error as Error).message} />}
      {data && (
        <div className="grid gap-6 md:grid-cols-2">
          {data.slice(0, 4).map((collection) => (
            <CollectionCard key={collection.id} collection={collection} />
          ))}
        </div>
      )}
    </section>
  );
}
