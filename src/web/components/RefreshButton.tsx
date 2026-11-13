import { SessionExpiredError } from '../apiResponse';
import { useNow, useRefresh } from '../api';
import { formatRelative } from '../format';
import { Button } from './Button';

/** Quiet secondary action: check Instagram now, then reload. Status text sits beside it. */
export function RefreshButton({ className = '' }: { className?: string }) {
  const refresh = useRefresh();
  const now = useNow();
  const data = refresh.data;

  let status: React.ReactNode = null;
  if (refresh.isPending) status = 'Checking…';
  else if (refresh.isError) {
    status =
      refresh.error instanceof SessionExpiredError ? (
        <span className="text-bad">
          Your sign-in expired.{' '}
          <button type="button" onClick={() => location.reload()} className="underline underline-offset-2 cursor-pointer min-h-11">
            Sign in again
          </button>
        </span>
      ) : (
        <span className="text-bad break-words">{refresh.error.message}</span>
      );
  } else if (data) {
    status = data.error ? (
      <span className="text-bad break-words">{data.error}</span>
    ) : data.newMedia.length > 0 ? (
      'Found 1 new post'
    ) : (
      `Updated ${formatRelative(data.checkedAt, now)}`
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <Button onClick={() => refresh.mutate()} disabled={refresh.isPending} aria-busy={refresh.isPending}>
        {refresh.isPending ? 'Checking…' : 'Refresh'}
      </Button>
      <span role="status" className="text-sm text-ink-2">
        {refresh.isPending ? null : status}
      </span>
    </div>
  );
}
