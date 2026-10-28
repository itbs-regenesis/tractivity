import type { ReactNode } from 'react';

/** A template (not a layout) starts again on every navigation, so each BA page fades in. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
