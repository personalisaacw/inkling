import { SessionExpiredError } from '../apiResponse';
import { Button } from './Button';
import { EmptyState } from './EmptyState';

interface Props {
  error: Error | null;
  onRetry: () => void;
  retrying?: boolean;
}

export function QueryError({ error, onRetry, retrying }: Props) {
  if (error instanceof SessionExpiredError) {
    return (
      <EmptyState
        tone="error"
        title="Your sign-in expired"
        action={
          <Button variant="primary" onClick={() => location.reload()}>
            Sign in again
          </Button>
        }
      >
        Sign in again to keep seeing your latest numbers.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      tone="error"
      title="Can't load your data"
      action={
        <Button variant="primary" onClick={onRetry} disabled={retrying}>
          {retrying ? 'Retrying…' : 'Try again'}
        </Button>
      }
    >
      {error?.message ?? 'Something went wrong.'} The dashboard retries on its own every 30 seconds.
    </EmptyState>
  );
}
