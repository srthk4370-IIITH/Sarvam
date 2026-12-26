"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { local } from "@/lib/local";
import { useShell } from "@/components/shell/AppShell";
import { YouPanel, StatsPanel, LibraryLoom } from "@/components/blocks/you";
import { LibraryLinks } from "@/components/blocks/reading";
import { Readout } from "@/components/ui";

/**
 * You: who the reader is becoming (identity, PRD 4.2 rule 12). Growth, not points.
 * Profile, languages, help dial default, age band, accessibility, streak opt-in and privacy live in
 * YouPanel; reading stats in StatsPanel; the loom of every book read in LibraryLoom; links between
 * books (only parts already read) in LibraryLinks.
 */
export default function YouPage() {
  const router = useRouter();
  const { books } = useShell();
  const [started, setStarted] = useState<{ book_id: string; position: number }[]>([]);

  useEffect(() => {
    if (!books) return;
    queueMicrotask(() =>
      setStarted(
        books.flatMap((b) => {
          const s = local.spot(b.id);
          return s ? [{ book_id: b.id, position: s.position }] : [];
        }),
      ),
    );
  }, [books]);

  const open = (id: string) => router.push(`/read/${id}`);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-10 pb-10 sm:px-8">
      <div className="label mb-3">You</div>
      <h1 className="display text-4xl font-semibold text-text sm:text-5xl">The reader you&apos;re becoming</h1>
      <div className="mt-3 flex gap-3">
        <Readout value={books?.length ?? "–"} label="on the shelf" />
        <span className="text-text-3">·</span>
        <Readout value={started.length} label="started" />
      </div>

      <section className="mt-10" aria-label="Your loom">
        <LibraryLoom height={360} onOpenBook={open} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <YouPanel
          onLanguage={(code) => local.set("lang:default", code)}
        />
        <div className="space-y-6">
          <StatsPanel onOpenBook={open} />
          {started.length > 1 && <LibraryLinks books={started} />}
        </div>
      </div>
    </div>
  );
}
