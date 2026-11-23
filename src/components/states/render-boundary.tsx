'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

type Props = {
  /** Shown when something inside fails to draw. */
  title: string;
  retryLabel: string;
  children: ReactNode;
  /** Called after the person pressed the retry button, before the content is drawn again. */
  onRetry?: () => void;
};

type State = { failed: boolean };

/**
 * Keeps a drawing fault inside one part of a page. The rest of the page stays usable and the
 * person can try again, instead of the whole screen being replaced by the failure page.
 */
export class RenderBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // The text of the fault is not shown to the person and nothing is sent anywhere (no telemetry).
  }

  private retry = () => {
    this.props.onRetry?.();
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid justify-items-start gap-3 rounded-2xl bg-danger-soft p-4">
        <p className="text-sm font-medium text-danger">{this.props.title}</p>
        <Button size="sm" variant="outline" onClick={this.retry}>
          {this.props.retryLabel}
        </Button>
      </div>
    );
  }
}
