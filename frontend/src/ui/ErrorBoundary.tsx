import { Component, type ReactNode } from "react";

/** One broken widget must not blank the app. `fallback={null}` hides the widget quietly. */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.fallback === undefined ? <Broken /> : this.props.fallback;
  }
}

export function Broken() {
  return (
    <div role="alert" className="mx-auto max-w-md space-y-3 p-8 text-center">
      <p className="font-serif text-xl">Something on this screen didn't load.</p>
      <p className="text-sm opacity-70">Your books and your place are safe.</p>
      <button type="button" onClick={() => location.reload()} className="rounded-full border border-current/40 px-4 py-2 text-sm">Reload</button>
    </div>
  );
}
