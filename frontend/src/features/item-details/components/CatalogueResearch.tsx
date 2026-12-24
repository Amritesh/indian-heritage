import { catalogueFieldLabels, readCatalogueEnrichment, type CatalogueSource } from '@/shared/lib/catalogueEnrichment';

type Enrichment = NonNullable<ReturnType<typeof readCatalogueEnrichment>>;

function Sources({ sources }: { sources: CatalogueSource[] }) {
  if (!sources.length) return null;
  return <ul className="space-y-3 text-sm">{sources.map((source, index) =>
    <li key={`${source.url}-${index}`}>
      <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">{source.title}</a>
      <span className="ml-2 text-outline">{source.kind.replaceAll('_', ' ')}</span>
      {source.quote && <blockquote className="mt-1 border-l-2 border-outline-variant pl-3 text-on-surface-variant">{source.quote}</blockquote>}
      {source.gaps.length > 0 && <p className="mt-1 text-on-surface-variant">Comparability gaps: {source.gaps.join(', ')}</p>}
    </li>)}</ul>;
}

export function CatalogueResearch({ enrichment }: { enrichment: Enrichment }) {
  const { fields, evidence, identification, valuation } = enrichment;
  return <section className="space-y-6" aria-label="Catalogue research">
    <div className="bg-surface-container-low p-6 rounded-lg space-y-4">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest text-primary">Catalogue details</h2>
      <dl className="divide-y divide-outline-variant/20">
        {Object.entries(catalogueFieldLabels).map(([key, label]) => {
          const field = key as keyof typeof catalogueFieldLabels;
          return <div key={key} className="py-3 space-y-1">
            <dt className="metadata-label">{label}</dt>
            <dd className="text-sm text-on-surface">{fields[field] || 'Not established'} <span className="ml-2 text-xs text-outline">{field === 'issue_date' && fields[field] ? enrichment.sourceSupportedIssueDate ? 'Source-supported type date · not specimen certification' : 'Candidate date · unconfirmed' : evidence[field].provenance}</span></dd>
            {evidence[field].reason && <dd className="text-xs text-on-surface-variant">{evidence[field].reason}</dd>}
          </div>;
        })}
      </dl>
    </div>
    {enrichment.curation && <section aria-label="Curation field evidence" className="border border-outline-variant/20 rounded-lg p-6 space-y-4">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">Curation field evidence</h2>
      <p className="text-sm">Research status: {enrichment.curation.researchStatus.replaceAll('_', ' ')}</p>
      <p className="text-sm text-on-surface-variant">Research candidates do not replace retained catalogue details or establish specimen identity or price.</p>
      <p className="text-xs text-outline">Identity certification: Not established · Valuation support: Not established</p>
      {enrichment.curation.checkedAt && <p className="text-xs text-outline">Checked: <time dateTime={enrichment.curation.checkedAt}>{enrichment.curation.checkedAt}</time></p>}
      <dl className="divide-y divide-outline-variant/20">
        {enrichment.curation.fields.map(entry => <div key={entry.field} className="py-3 space-y-2">
          <dt className="metadata-label">{catalogueFieldLabels[entry.field as keyof typeof catalogueFieldLabels] || entry.field.replaceAll('_', ' ')}</dt>
          <dd className="text-sm text-on-surface">{entry.value || 'Not established'}</dd>
          <dd className={`text-xs ${entry.status === 'conflict' ? 'text-error' : 'text-on-surface-variant'}`}>{({
            research_candidate: 'Research candidate · unconfirmed',
            unknown: 'Unknown · not established',
            conflict: 'Conflict · unresolved',
            unsupported: 'Unsupported · evidence missing',
            supported: 'Source-supported field · not specimen certification',
          } as Record<string, string>)[entry.status]}</dd>
          <dd className="text-sm text-on-surface-variant">{entry.reason || 'No field-specific rationale supplied.'}</dd>
          <dd>{entry.citations.length ? <Sources sources={entry.citations} /> : <p className="text-xs text-outline">No citations supplied for this field.</p>}</dd>
        </div>)}
      </dl>
      {!enrichment.curation.fields.length && <p className="text-sm text-on-surface-variant">No structured field evidence supplied.</p>}
      {enrichment.curation.findings.length > 0 && <ul className="list-disc pl-5 space-y-2 text-sm text-on-surface-variant">{enrichment.curation.findings.map((finding, index) => <li key={index}>{finding.replaceAll('_', ' ')}</li>)}</ul>}
    </section>}
    <div className="border border-outline-variant/20 rounded-lg p-6 space-y-3">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">Identification & research</h2>
      <p className="text-sm">{identification.status.replaceAll('_', ' ')}{identification.confidence && ` · Confidence: ${identification.confidence}`}</p>
      {identification.reasons.length > 0
        ? <ul className="list-disc pl-5 space-y-2 text-sm text-on-surface-variant">{identification.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
        : <p className="text-sm text-on-surface-variant">No specimen identification rationale supplied.</p>}
      <Sources sources={enrichment.sources} />
    </div>
    <div className="border border-outline-variant/20 rounded-lg p-6 space-y-3">
      <h2 className="font-label text-xs font-bold uppercase tracking-widest">Valuation evidence</h2>
      <p className="text-sm">Research status: {valuation.status.replaceAll('_', ' ')}</p>
      <p className="text-sm">Supported specimen estimate: Not established</p>
      {valuation.askingAmount !== null && <>
        <p className="text-sm">Conditional dealer asking benchmark</p>
        <p className="font-headline text-2xl">₹{valuation.askingAmount.toLocaleString('en-IN')}</p>
        <p className="text-sm text-on-surface-variant">Single asking quote, not a realised sale or confirmed stamp value. No defensible estimate range.</p>
      </>}
      {valuation.range && valuation.status !== 'unpriced' && <>
        <p className="font-headline text-2xl">₹{valuation.range[0].toLocaleString('en-IN')} – ₹{valuation.range[1].toLocaleString('en-IN')}</p>
        <p className="text-sm text-on-surface-variant">Conditional research range, not a certified specimen value. Asking evidence is not a realised sale.</p>
      </>}
      {valuation.basis && <p className="text-sm text-on-surface-variant">{valuation.basis}</p>}
      {valuation.unpricedReason && <p className="text-sm text-on-surface-variant">{valuation.unpricedReason}</p>}
      {!valuation.range && !valuation.unpricedReason && <p className="text-sm text-on-surface-variant">No sourced specimen price range supplied.</p>}
      <p className="text-xs text-outline">Excluded from supported valuation totals.</p>
      <Sources sources={valuation.sources} />
    </div>
  </section>;
}
