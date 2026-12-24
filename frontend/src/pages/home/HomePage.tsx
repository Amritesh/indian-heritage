import { useQuery } from '@tanstack/react-query';
import { getArchivePublicStatsFromApi } from '@/entities/archive/api/archiveStatsClient';
import { formatArchiveWorth } from '@/entities/archive/api/archiveStatsService';
import { useCollections } from '@/entities/collection/hooks/useCollections';
import { FeaturedHighlights } from '@/features/home/components/FeaturedHighlights';
import { HomeSpotlight } from '@/features/home/components/HomeSpotlight';
import { HeroBanner } from '@/shared/ui/HeroBanner';

export function HomePage() {
  const { data: collections } = useCollections();
  const featured = collections?.find((collection) => collection.heroImage?.startsWith('https://'));
  const { data: stats, isLoading } = useQuery({
    queryKey: ['home', 'archive-stats'], queryFn: getArchivePublicStatsFromApi, staleTime: 1000 * 60 * 10,
  });
  const statCards = [
    { value: isLoading ? '…' : stats?.items?.toLocaleString() ?? '—', label: 'Catalogue records' },
    { value: isLoading ? '…' : String(stats?.collections ?? '—'), label: 'Collections' },
    { value: isLoading ? '…' : String(stats?.materials ?? '—'), label: 'Materials' },
    { value: isLoading ? '…' : formatArchiveWorth(stats?.totalWorth), label: 'Reported estimates' },
  ];
  return (
    <>
      <section className="page-shell pt-8"><HeroBanner imageUrl={featured?.heroImage} imageLabel={featured?.displayName} /></section>
      <section className="page-shell pt-0">
        <div className="archive-stats grid grid-cols-2 md:grid-cols-4">
          {statCards.map((stat) => <div key={stat.label} className="archive-stat"><div className="font-headline text-3xl text-on-surface">{stat.value}</div><div className="font-label text-[10px] uppercase tracking-widest text-outline">{stat.label}</div></div>)}
        </div>
        <p className="mt-4 text-xs text-outline">Records may include draft crops and groups. Reported estimates are not a verified valuation of the collection.</p>
      </section>
      <FeaturedHighlights />
      <HomeSpotlight />
    </>
  );
}
