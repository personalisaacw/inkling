import type { ButtonHTMLAttributes, Ref } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'secondary', className = '', ...rest }: Props) {
  const style =
    variant === 'primary'
      ? 'bg-action text-action-ink border-transparent'
      : 'btn-secondary bg-transparent text-ink border-line hover:border-ink-3';
  return (
    <button
      {...rest}
      className={`min-h-11 px-4 rounded-control border text-sm font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-default ${style} ${className}`}
    />
  );
}
