import { asRecord } from '@/shared/lib/catalogueEnrichment';
import { readMedalResearch } from '@/shared/lib/medalCatalogue';
import { readMedalPriceReference } from '@/shared/lib/medalValuation';

export function MedalCatalogueResearch({ attributes }: { attributes?: Record<string, unknown> | null }) {
  const research = readMedalResearch(attributes);
  const priceReference = readMedalPriceReference(attributes);
  const payload = asRecord(attributes?.medal_catalogue_v1);
  const raw = payload.schema_version === 1 ? payload : {};
  const uncertainties = (Array.isArray(raw.uncertainties) ? raw.uncertainties : []).filter((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  return <section aria-label="Medal catalogue and evidence" className="space-y-6">
    <div className="bg-surface-container-low p-6 rounded-lg space-y-4">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest text-primary">Medal catalogue observations</h2>
      <p className="text-sm text-on-surface-variant">Retained album observations are not certification of this specimen, its attribution or authenticity.</p>
      {research.fields.length ? <dl className="divide-y divide-outline-variant/20">
        {research.fields.map(field => <div key={field.field} className="py-3 space-y-1">
          <dt className="metadata-label">{field.label}</dt>
          <dd className="text-sm">{field.value}</dd>
          <dd className="text-xs text-outline">{field.evidence}</dd>
          <dd className="text-xs text-outline">Evidence: {field.sourceIds.join(', ')}</dd>
        </div>)}
      </dl> : <p className="text-sm">No evidence-bound catalogue fields retained. Raw values without matching claims and sources are not presented as specimen facts.</p>}
    </div>
    <div className="border border-outline-variant/20 rounded-lg p-6 space-y-3">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">Album sources and captions</h2>
      <p className="text-sm">{research.binding ? 'Caption association supported by visual critic only; source-reported, not historically verified.' : 'Caption association unconfirmed. Nearby source text is not a confirmed specimen attribution.'}</p>
      {research.sources.length ? research.sources.map((source, index) => <div key={`${source.id}-${index}`} className="space-y-2">
        {source.url ? <a href={source.url} target="_blank" rel="noreferrer noopener" className="text-sm text-primary underline">Album source{source.page ? ` · page ${source.page}` : ''}</a> : <p className="text-sm">Album source{source.page ? ` · page ${source.page}` : ''} · link unavailable</p>}
        <p className="text-xs text-outline">Source ID: {source.id}</p>
        {source.excerpt.trim() ? <blockquote className="text-sm whitespace-pre-wrap">{source.excerpt}</blockquote> : <p className="text-sm text-outline">No caption excerpt retained; open the source page for inspection. No transcription inferred.</p>}
      </div>) : <p className="text-sm">No retained album source supplied.</p>}
    </div>
    {priceReference && <div className="border border-outline-variant/20 rounded-lg p-6 space-y-3">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">{priceReference.comparables.some(source => source.evidence_kind === 'dealer_asking_single') ? 'Comparable price references' : 'Comparable sale prices'}</h2>
      <p className="text-sm">Reference only — not a valuation of this medal. Recipient, condition and authenticity are unverified; excluded from album total.</p>
      <p className="text-sm text-on-surface-variant">{priceReference.basis}</p>
      {priceReference.low_gbp !== undefined && priceReference.high_gbp !== undefined && <p className="text-sm font-semibold">Indicative reference range: GBP {priceReference.low_gbp.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 20 })}–{priceReference.high_gbp.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 20 })}</p>}
      {priceReference.comparables.map((source, index) => <div key={`${source.url}-${index}`} className="space-y-2">
        <p className="text-sm font-semibold">GBP {source.amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 20 })}</p>
        <a href={source.url} target="_blank" rel="noreferrer noopener" className="text-sm text-primary underline">{source.title}</a>
        <p className="text-xs text-outline">{source.evidence_kind === 'dealer_asking_single' ? 'Dealer asking price · not a realised sale' : 'Realised auction price · single lot'}</p>
        {source.sale_date && <p className="text-xs text-outline">Sale date: {source.sale_date}</p>}
        {source.observed_at && <p className="text-xs text-outline">Observed at: {source.observed_at}</p>}
        <p className="text-sm">{source.lot_description}</p>
        <blockquote className="text-sm whitespace-pre-wrap">{source.quoted_text}</blockquote>
      </div>)}
    </div>}
    <div className="border border-outline-variant/20 rounded-lg p-6 space-y-3">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">Research and verification gaps</h2>
      <p className="text-sm">{raw.research_status === 'source_observed_external_match_held' ? 'External reference matching: Not completed. Processing retained source observations and visual critic checks only.' : 'External reference matching: No completed matching evidence retained.'}</p>
      <p className="text-sm">Weight, metal, grade and authenticity require physical examination or independent evidence; an album image cannot establish them. Face pairing is not inferred.</p>
      <p className="text-sm">Specimen valuation: No supported estimate presented. Source observations do not establish a market price.</p>
      {uncertainties.length > 0 && <div><h3 className="metadata-label">Retained uncertainties</h3><ul className="list-disc pl-5 text-sm">{uncertainties.map((uncertainty, index) => <li key={index}>{uncertainty}</li>)}</ul></div>}
    </div>
  </section>;
}
