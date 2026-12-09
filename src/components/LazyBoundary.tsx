import { Component, Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ErrorState, LoadingState } from './LoadState'

interface State {
  error: unknown
  failed: boolean
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, failed: false }

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <ErrorState error={this.state.error} onRetry={() => this.setState({ error: null, failed: false })} />
  }
}

/** Suspense plus error boundary for lazy routes. Resets when the path changes, so navigation stays usable after a failed chunk load. */
export function LazyBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <RouteErrorBoundary key={pathname}>
      <Suspense fallback={<LoadingState />}>{children}</Suspense>
    </RouteErrorBoundary>
  )
}
