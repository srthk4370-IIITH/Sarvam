import { Component, Suspense, type ReactNode } from "react";
import { ErrorLine, Ink, Panel } from "@/ui/kit";
import { PanelTitle } from "./kit";
import type { FeatureDef, FeatureProps } from "./types";

/** Keeps one broken feature from taking the reader down. */
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message || "This tool hit a problem." };
  }
  render() {
    return this.state.err ? <ErrorLine>{this.state.err}</ErrorLine> : this.props.children;
  }
}

export function Mount({ def, props }: { def: FeatureDef; props: FeatureProps }) {
  const C = def.component;
  return (
    <Guard key={`${def.id}:${props.selection?.position ?? ""}:${props.selection?.text.length ?? ""}`}>
      <Suspense fallback={<Ink />}>
        <C {...props} />
      </Suspense>
    </Guard>
  );
}

/** A feature opened from the desk, command line or select-a-line bar: a side sheet. */
export function FeatureSheet({ def, props, onClose }: { def: FeatureDef | null; props: Omit<FeatureProps, "onClose">; onClose: () => void }) {
  return (
    <Panel open={!!def} onClose={onClose} title={def?.title} width="min(460px, 100vw)">
      {def && (
        <PanelTitle.Provider value={def.title}>
          <p className="mb-4 text-sm text-ivory-3">{def.blurb}</p>
          <Mount def={def} props={{ ...props, onClose }} />
        </PanelTitle.Provider>
      )}
    </Panel>
  );
}
