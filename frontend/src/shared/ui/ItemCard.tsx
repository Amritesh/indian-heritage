import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/context/AuthContext';
import { ItemRecord } from '@/entities/item/model/types';
import { ImageWithFallback } from '@/shared/ui/ImageWithFallback';
import { readCatalogueEnrichment } from '@/shared/lib/catalogueEnrichment';
import { isMedalsDomain, readMedalResearch } from '@/shared/lib/medalCatalogue';
import { stampDraftLabel } from '@/shared/lib/stampDrafts';

type ItemCardProps = {
  item: ItemRecord;
  tagHrefBuilder?: (tag: string) => string;
};

/** Typography only: retain source words; never build an attribution from fields. */
function readableMedalTitle(title: string, hasEvidence: boolean) {
  const sourceTitle = (hasEvidence ? title.replace(/^source-(?:reported|captioned)\s*:\s*/i, '') : title).trim();
  if (sourceTitle !== sourceTitle.toUpperCase()) return sourceTitle;
  return sourceTitle.toLowerCase().replace(/^\p{L}/u, letter => letter.toUpperCase());
}

export function ItemCard({ item, tagHrefBuilder }: ItemCardProps) {
  const titleId = useId();
  const { isAdmin } = useAuth();
  const isMedal = isMedalsDomain(item);
  const medalFields = isMedal ? readMedalResearch(item.attributes).fields.filter(({ field }) =>
    field === 'year' || field === 'category' || field === 'issuer' || field === 'event') : [];
  const provenanceId = useId();
  const medalEvidence = isMedal ? ([...new Set(medalFields.map(({ evidence }) => evidence))].join(' / ') || 'Unconfirmed caption association · not authenticated') : '';
  const enrichment = isMedal ? null : readCatalogueEnrichment(item.attributes);
  const period = enrichment?.fields.issue_date
    ? `${enrichment.fields.issue_date} · ${enrichment.evidence.issue_date.provenance}`
    : enrichment?.fields.period ? `${enrichment.fields.period} · ${enrichment.evidence.period.provenance}` : item.period;

  return (
    <article className="relative museum-card group">
      {isAdmin && (
        <Link
          to={`/admin/items/${item.id}/edit`}
          className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-surface-container-lowest/95 px-3 py-2 text-[11px] font-label font-bold uppercase tracking-widest text-primary shadow-sm transition-colors hover:bg-surface-container-lowest"
          aria-label={`Edit ${item.title}`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-sm">edit</span>
          Edit
        </Link>
      )}
      <Link to={`/items/${item.id}`} className="museum-card-link" aria-labelledby={titleId} aria-describedby={medalEvidence ? provenanceId : undefined}>
        <div className="h-56 relative overflow-hidden bg-surface-container-low">
          <ImageWithFallback
            src={item.imageUrl}
            alt={item.imageAlt}
            objectFit="contain"
            className="transition-transform duration-500 group-hover:scale-105 p-5"
            wrapperClassName="h-56"
          />
          {!isMedal && item.materials.length > 0 && (
            <div className="absolute top-3 right-3 bg-surface-container-lowest/95 text-on-surface-variant px-2 py-1 rounded-sm text-xs font-label">
              {item.materials[0]}
            </div>
          )}
        </div>
        <div className="museum-card-caption space-y-3">
          <div>
            <h3 id={titleId} className={isMedal ? 'museum-card-title line-clamp-2 min-h-[3rem]' : 'museum-card-title'} title={isMedal ? item.title : undefined}>{isMedal ? readableMedalTitle(item.title, Boolean(medalEvidence)) : enrichment?.title || item.title}</h3>
            {medalEvidence && <p id={provenanceId} className="sr-only">{medalEvidence}</p>}
            {!isMedal && item.subtitle && <p className="mt-2 text-sm text-on-surface-variant italic leading-relaxed">{item.subtitle}</p>}
            {(item.itemType === 'stamp' || item.domainSlug === 'stamps' || item.domainSlug === 'philately') && <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">{stampDraftLabel(item.attributes)}</p>}
          </div>
          <div className="flex gap-3 justify-between items-start border-t border-outline-variant/20 pt-4">
            {isMedal ? <div className="museum-card-metadata grid grid-cols-2 gap-x-3 gap-y-1 min-w-0 flex-1">
              {medalFields.length === 0 && <span>Catalogue details unconfirmed</span>}
              {medalFields.map(({ field, label, value }) => (
                <span key={field} className="block line-clamp-1" title={`${label}: ${value}`}>{field === 'category' ? 'Category' : label}: {field === 'category' ? readableMedalTitle(value.replace(/\s*\(source-reported\)\s*$/i, ''), true).replace(/^\p{L}/u, letter => letter.toUpperCase()) : value}</span>
              ))}
            </div> : <span className="museum-card-metadata">
              {period || (item.itemType === 'stamp' ? 'Issue date unconfirmed' : 'Undated')} {item.location ? `\u2022 ${item.location}` : ''}
            </span>}
            <span aria-hidden="true" className="museum-card-action">View <span className="material-symbols-outlined text-sm">arrow_forward</span></span>
          </div>
        </div>
      </Link>
      {!isMedal && item.tags.length > 0 && (
        <div className="museum-card-tags">
          {item.tags.slice(0, 3).map((tag) => (
            <Link key={tag} className="archival-chip museum-tag" to={tagHrefBuilder ? tagHrefBuilder(tag) : `/search?tag=${encodeURIComponent(tag)}`}>
              {tag}
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}
