import { Button } from './Button';
import { EmptyState } from './EmptyState';

interface Props {
  error: Error | null;
  onRetry: () => void;
  retrying?: boolean;
}

export function QueryError({ error, onRetry, retrying }: Props) {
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
