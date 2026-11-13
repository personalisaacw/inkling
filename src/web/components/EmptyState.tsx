import type { ReactNode } from 'react';

interface Props {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: 'default' | 'error';
}

export function EmptyState({ title, children, action, tone = 'default' }: Props) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className="border border-dashed border-ink-3/50 rounded-panel px-5 py-8 max-w-xl"
    >
      <h2 className={`text-xl font-semibold ${tone === 'error' ? 'text-bad' : ''}`}>{title}</h2>
      {children ? <p className="text-ink-2 mt-2">{children}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
