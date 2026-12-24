// Banknote price provenance is stored in numismatic_item_profiles.attributes.price_status.
// Legacy records without this field retain their existing display; never infer verification
// merely because a numeric price was supplied.
export function priceNeedsConfirmation(status: string | undefined): boolean {
  return Boolean(status && status !== 'supported_estimate');
}

export function priceStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'guide_reference': return 'Guide-book reference only — specimen match unconfirmed';
    case 'family_reference': return 'Related family reference — not a verified sale for this note';
    case 'series_reference': return 'Related series reference — not a verified sale for this note';
    case 'denomination_reference': return 'Denomination reference — type match unconfirmed';
    case 'lot_share': return 'Rough share of a group lot — unconfirmed';
    case 'face_value': return 'Face value only — not a collector-market estimate';
    case 'indicative': return 'Indicative estimate — further market confirmation needed';
    case 'no_market_evidence': return 'No defensible market price found yet';
    case 'price_queued': return 'Price research pending';
    case 'unidentified': return 'Identification and price pending review';
    default: return status ? 'Unconfirmed estimate — further review needed' : '';
  }
}
