import { StatePanel } from '@/shared/ui/StatePanel';

type ErrorStateProps = {
  title?: string;
  message?: string;
  error?: unknown;
  onRetry?: () => void;
};

export function ErrorState({ title = 'Unable to load this page', message, error, onRetry }: ErrorStateProps) {
  const detail = message || (typeof error === 'string' ? error : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : 'The archive could not be loaded. Check your connection and try again.');
  return (
    <StatePanel eyebrow="Loading error" title={title} description={detail} tone="error" icon="error">
      <div className="flex flex-wrap gap-4">
        <button type="button" className="btn-secondary" onClick={onRetry ?? (() => window.location.reload())}>Try again</button>
        <a className="btn-secondary" href="/collections">Back to collections</a>
      </div>
    </StatePanel>
  );
}
