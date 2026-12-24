import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useCollections } from '@/entities/collection/hooks/useCollections';
import { useQuery } from '@tanstack/react-query';
import { getCollectionItemsBySlugFromSupabase } from '@/entities/item/api/itemService.supabase';
import { getCollectionItems } from '@/entities/item/api/itemService';
import { hasSupabaseEnv } from '@/shared/config/supabase';
import { ItemSkeletonGrid } from '@/shared/ui/Skeletons';
import { ErrorState } from '@/shared/ui/ErrorState';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ItemGrid } from '@/shared/ui/ItemGrid';
import { SectionHeader } from '@/shared/ui/SectionHeader';

export function HomeSpotlight() {
  const { data: collections } = useCollections();
  const featuredCollectionSlug = useMemo(() => collections?.[0]?.slug ?? '', [collections]);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['home', 'preview-items', featuredCollectionSlug],
    queryFn: () => hasSupabaseEnv
      ? getCollectionItemsBySlugFromSupabase(featuredCollectionSlug, undefined, 3)
      : getCollectionItems({ collectionSlug: featuredCollectionSlug, limit: 3, sort: 'featured' }),
    enabled: Boolean(featuredCollectionSlug),
    staleTime: 1000 * 60 * 10,
  });

  const items = data?.slice(0, 3) ?? [];

  return (
    <section className="page-shell">
      <SectionHeader
        eyebrow="From the catalogue"
        title="A closer look"
        description="Photographs and recorded details offer a starting point for exploration. Draft records and unresolved identities remain labelled as such."
        action={
          <Link to="/search" className="btn-ghost flex items-center gap-2">
            Search archive
            <span className="material-symbols-outlined text-sm">search</span>
          </Link>
        }
      />

      {isLoading && <ItemSkeletonGrid count={3} />}
      {isError && <ErrorState message={(error as Error).message} />}
      {items.length > 0 && <ItemGrid items={items} />}
      {!isLoading && items.length === 0 && (
        <EmptyState
          title="No records to show here yet"
          description="Explore the collections or search the catalogue to find other records."
          icon="archive"
        />
      )}
    </section>
  );
}
