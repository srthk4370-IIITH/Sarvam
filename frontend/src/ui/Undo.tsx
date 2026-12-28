import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import type { Pending } from "./undoable";

export function UndoBar() {
  const t = useT();
  const [label, setLabel] = useState("");
  const pending = useRef<{ run: () => void; timer: number } | null>(null);
  useEffect(() => {
    const flush = () => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      clearTimeout(p.timer);
      setLabel("");
      p.run();
    };
    const add = (e: Event) => {
      flush();
      const { label, run } = (e as CustomEvent<Pending>).detail;
      pending.current = { run, timer: window.setTimeout(flush, 6000) };
      setLabel(label);
    };
    addEventListener("bb:undo", add);
    return () => {
      removeEventListener("bb:undo", add);
      flush();
    };
  }, []);
  if (!label) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-sm items-center justify-between gap-3 rounded-full border border-line-2 bg-room-2 py-2 pr-2 pl-5 text-sm text-ivory shadow-2xl">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={() => {
          if (pending.current) clearTimeout(pending.current.timer);
          pending.current = null;
          setLabel("");
        }}
        className="rounded-full bg-maroon px-4 py-1.5"
      >
        {t("undo", "Undo")}
      </button>
    </div>
  );
}
