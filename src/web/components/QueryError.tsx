import { SessionExpiredError } from '../apiResponse';
import { signInHref } from '../signIn';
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
        title="Sign in to see your posts"
        action={
          <Button variant="primary" onClick={() => location.assign(signInHref(location))}>
            Sign in
          </Button>
        }
      >
        Your posts and numbers appear once you sign in.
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
      {error?.message ?? 'Something went wrong.'}
    </EmptyState>
  );
}
