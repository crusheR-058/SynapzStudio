import { Component, type ReactNode } from 'react'

// Contains a render error to the part of the app it wraps. Without one, React
// removes the whole page, and data that keeps failing to render would do so
// again on every launch.
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: unknown },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="state state--error" style={{ minHeight: '60vh' }} role="alert">
        <p>Something went wrong.</p>
        <button className="btn-solid" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
