import { buildFirebaseMediaUrl } from './storage';

export function formatItemCount(count?: number | null) {
  if (count === null || count === undefined) return 'Archive pending';
  return `${count.toLocaleString()} items`;
}

export function formatCurrency(amount?: number | null) {
  if (!amount) return null;
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)} L`;
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function gsUrlToHttps(gsUrl?: string | null): string {
  if (!gsUrl) return '';
  if (!gsUrl.startsWith('gs://')) return gsUrl;
  return buildFirebaseMediaUrl(gsUrl);
}
