/** A removal that waits a few seconds, so it can be taken back. */
export type Pending = { label: string; run: () => void };
export function undoable(label: string, run: () => void) {
  dispatchEvent(new CustomEvent<Pending>("bb:undo", { detail: { label, run } }));
}
