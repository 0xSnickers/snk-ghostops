import { Component, type ErrorInfo, type ReactNode } from 'react';
import { telemetry } from '@/services/telemetry';
import { ErrorFallback } from './ErrorFallback';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/** 渲染期错误兜底（路由内错误由 RouteErrorPage 处理）。 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    telemetry.captureError(error, {
      componentStack: errorInfo.componentStack,
      source: 'react_error_boundary',
    });
  }

  reset = () => this.setState({ hasError: false, error: null });

  override render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? <ErrorFallback error={this.state.error} onRetry={this.reset} />
      );
    }

    return this.props.children;
  }
}
