export function parseGsUrl(value?: string | null) {
  if (!value || !value.startsWith('gs://')) return null;
  const withoutScheme = value.slice(5);
  const slashIndex = withoutScheme.indexOf('/');
  if (slashIndex === -1) return null;
  const bucket = withoutScheme.slice(0, slashIndex);
  const path = withoutScheme.slice(slashIndex + 1);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(bucket) || !path.trim()) return null;
  return {
    bucket,
    path,
  };
}

export function buildFirebaseMediaUrl(gsUrl?: string | null) {
  const parsed = parseGsUrl(gsUrl);
  if (!parsed) return '';
  return `https://firebasestorage.googleapis.com/v0/b/${parsed.bucket}/o/${encodeURIComponent(parsed.path)}?alt=media`;
}
