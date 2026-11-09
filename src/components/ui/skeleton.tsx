import { cn } from '@/lib/utils';

/**
 * A placeholder with the size of the thing that is coming. The travelling light is drawn by
 * globals.css ([data-slot="skeleton"]); with reduced motion it stands still.
 */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('rounded-xl', className)}
      {...props}
    />
  );
}

export { Skeleton };
