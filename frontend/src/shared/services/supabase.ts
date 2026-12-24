import { hasSupabaseEnv, supabaseConfig } from '@/shared/config/supabase';

type QueryValue = string | number | boolean | null | undefined;
const DEFAULT_SELECT_PAGE_SIZE = 1000;

function buildHeaders() {
  return {
    apikey: supabaseConfig.anonKey,
    Authorization: `Bearer ${supabaseConfig.anonKey}`,
    'Content-Type': 'application/json',
  };
}

function buildUrl(path: string, query?: Record<string, QueryValue>) {
  const url = new URL(`${supabaseConfig.url}/rest/v1/${path}`);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value != null) {
        url.searchParams.set(key, String(value));
      }
    });
  }
  return url.toString();
}

function hasExplicitWindow(query?: Record<string, QueryValue>) {
  if (!query) return false;
  return query.limit != null || query.offset != null;
}

async function upstreamError(response: Response, operation: 'select' | 'count', path: string): Promise<Error> {
  const context = `Supabase ${operation} failed (${response.status}) for ${path}`;
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object') {
      const message = 'message' in body && typeof body.message === 'string' ? body.message : '';
      const code = 'code' in body && typeof body.code === 'string' ? body.code : '';
      return new Error(`${context}${message ? `: ${message}` : ''}${code ? ` [${code}]` : ''}`);
    }
  } catch { /* HEAD responses and proxy errors may not contain JSON. */ }
  return new Error(context);
}

async function supabaseSelectPage<T>(path: string, query?: Record<string, QueryValue>): Promise<T[]> {
  const response = await fetch(buildUrl(path, query), {
    headers: buildHeaders(),
  });

  if (!response.ok) {
    throw await upstreamError(response, 'select', path);
  }

  return (await response.json()) as T[];
}

export async function supabaseSelect<T>(path: string, query?: Record<string, QueryValue>): Promise<T[]> {
  if (!hasSupabaseEnv) return [];
  if (hasExplicitWindow(query)) {
    return supabaseSelectPage<T>(path, query);
  }

  const rows: T[] = [];
  let offset = 0;

  while (true) {
    const batch = await supabaseSelectPage<T>(path, {
      ...(query ?? {}),
      limit: DEFAULT_SELECT_PAGE_SIZE,
      offset,
    });
    rows.push(...batch);
    if (batch.length < DEFAULT_SELECT_PAGE_SIZE) break;
    offset += DEFAULT_SELECT_PAGE_SIZE;
  }

  return rows;
}

export async function supabaseMaybeSingle<T>(path: string, query?: Record<string, QueryValue>): Promise<T | null> {
  const rows = await supabaseSelect<T>(path, query);
  return rows[0] ?? null;
}

export async function supabaseCount(path: string, query?: Record<string, QueryValue>): Promise<number> {
  if (!hasSupabaseEnv) return 0;

  const response = await fetch(buildUrl(path, query), {
    method: 'HEAD',
    headers: {
      ...buildHeaders(),
      Prefer: 'count=exact',
    },
  });

  if (!response.ok) {
    throw await upstreamError(response, 'count', path);
  }

  const rangeHeader = response.headers.get('content-range') ?? '';
  const total = Number(rangeHeader.split('/')[1] ?? 0);
  return Number.isFinite(total) ? total : 0;
}
