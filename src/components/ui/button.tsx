import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl text-sm leading-none font-bold whitespace-nowrap outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'clay clay-interactive bg-primary text-primary-foreground',
        destructive:
          'clay clay-interactive bg-destructive text-destructive-foreground focus-visible:ring-destructive/30',
        outline: 'clay-flat clay-interactive border border-input bg-card text-card-foreground',
        secondary: 'clay-flat clay-interactive bg-secondary text-secondary-foreground',
        ghost:
          'transition-colors duration-150 hover:bg-accent hover:text-accent-foreground active:bg-secondary',
        link: 'text-primary-text underline-offset-4 transition-colors hover:underline',
      },
      size: {
        // Default and lg meet the 48px thumb target. sm and xs are for dense desktop tables only.
        default: 'h-12 px-5 py-2 text-base has-[>svg]:px-4',
        xs: "h-7 gap-1 rounded-lg px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: 'h-10 gap-1.5 rounded-xl px-3.5 text-sm has-[>svg]:px-3',
        lg: 'h-14 rounded-2xl px-6 text-base has-[>svg]:px-5',
        icon: 'size-12',
        'icon-xs': "size-7 rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-10',
        'icon-lg': 'size-14',
      },
    },
    compoundVariants: [
      // A disabled filled button is a flat grey well with legible text, not a washed out green
      {
        variant: ['default', 'destructive', 'secondary'],
        class:
          'disabled:border-transparent disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none',
      },
      {
        variant: ['outline', 'ghost', 'link'],
        class: 'disabled:text-muted-foreground disabled:opacity-70',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/**
 * The one button of the app. `loading` shows a spinner of the button's own colour in front of the
 * label, keeps the label (so the button does not change width) and blocks a second press, while
 * the screen reader hears that it is busy.
 */
function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    loading?: boolean | undefined;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      aria-busy={loading || undefined}
      disabled={asChild ? undefined : disabled || loading}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <LoaderCircle className="spinner" aria-hidden="true" /> : null}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
