import { useEffect, useState } from "react";

/** Grey lines while something loads; says so when it takes long. */
export function Skel({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" aria-label="Loading" className={`space-y-3 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded-full bg-white/10" style={{ width: `${90 - (i % 3) * 18}%` }} />
      ))}
      {slow && <p className="font-serif text-sm text-ivory-3 italic">Still thinking...</p>}
    </div>
  );
}
