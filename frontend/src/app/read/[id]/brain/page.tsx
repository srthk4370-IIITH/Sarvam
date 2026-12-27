import { Suspense } from "react";
import { BrainRoom } from "./BrainRoom";

export default function BrainPage() {
  return (
    <Suspense
      fallback={
        <main className="grid flex-1 place-items-center">
          <span className="label breathe">Waking the Book Brain</span>
        </main>
      }
    >
      <BrainRoom />
    </Suspense>
  );
}
