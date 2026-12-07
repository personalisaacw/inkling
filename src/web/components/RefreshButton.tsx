import { SessionExpiredError } from '../apiResponse';
import { useNow, useRefresh } from '../api';
import { signInHref } from '../signIn';
import { refreshStatusText } from '../refresh';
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
        <span className="text-ink-2">
          Signed out.{' '}
          <button
            type="button"
            onClick={() => location.assign(signInHref(location))}
            className="underline underline-offset-2 cursor-pointer min-h-11"
          >
            Sign in
          </button>
        </span>
      ) : (
        <span className="text-bad break-words">{refresh.error.message}</span>
      );
  } else if (data?.error) {
    status = <span className="text-bad break-words">{data.error}</span>;
  } else {
    status = refreshStatusText(data, now);
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <Button onClick={() => refresh.mutate()} disabled={refresh.isPending} aria-busy={refresh.isPending}>
        {refresh.isPending ? 'Checking…' : 'Refresh'}
      </Button>
      {status ? (
        <span role="status" className="text-sm text-ink-2">
          {status}
        </span>
      ) : null}
    </div>
  );
}
