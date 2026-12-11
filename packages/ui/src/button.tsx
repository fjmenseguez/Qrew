import { cva, type VariantProps } from 'class-variance-authority';
import { type ButtonHTMLAttributes } from 'react';
import { cn } from './cn.js';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-[10px] text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40 disabled:cursor-not-allowed',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-on-brand hover:bg-brand-hover',
        secondary: 'bg-surface text-fg border border-border hover:bg-muted',
        ghost: 'bg-transparent text-fg-secondary hover:bg-muted',
        danger: 'bg-transparent text-danger hover:bg-danger-soft',
      },
    },
    defaultVariants: {
      variant: 'primary',
    },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant }), className)} {...props} />;
}
