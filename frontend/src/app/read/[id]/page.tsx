import { Suspense } from "react";
import { Reader } from "./Reader";

export default function ReadPage() {
  return (
    <Suspense
      fallback={
        <main className="grid flex-1 place-items-center">
          <span className="label breathe">Opening your book</span>
        </main>
      }
    >
      <Reader />
    </Suspense>
  );
}
