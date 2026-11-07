import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl text-sm font-medium whitespace-nowrap outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'clay clay-interactive bg-primary text-primary-foreground',
        destructive:
          'clay clay-interactive bg-destructive text-destructive-foreground focus-visible:ring-destructive/30',
        outline: 'clay-flat clay-interactive border border-input bg-card text-card-foreground',
        secondary: 'clay-flat clay-interactive bg-secondary text-secondary-foreground',
        ghost: 'transition-colors duration-150 hover:bg-secondary hover:text-secondary-foreground',
        link: 'text-primary-text underline-offset-4 transition-colors hover:underline',
      },
      size: {
        // Default and lg meet the 48px thumb target. sm and xs are for dense desktop tables only.
        default: 'h-12 px-5 py-2 text-base has-[>svg]:px-4',
        xs: "h-7 gap-1 rounded-lg px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: 'h-9 gap-1.5 rounded-xl px-3 has-[>svg]:px-2.5',
        lg: 'h-14 rounded-2xl px-6 text-base has-[>svg]:px-5',
        icon: 'size-12',
        'icon-xs': "size-7 rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-9',
        'icon-lg': 'size-14',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
