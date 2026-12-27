import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, errorText, type BookSummary } from "@/lib/api";
import { catalogueApi } from "@/lib/api-catalogue";
import { Cover } from "@/ui/Cover";
import { Button, ErrorLine, spring } from "@/ui/kit";
import { BEST, sameTitle } from "./best";
import { HearIt } from "./HearIt";

/** The first-run pick (R3/R7): three covers, each with a voice. */
export function FirstPick({ onPicked }: { onPicked: (bookId: string) => void }) {
  const [shelf, setShelf] = useState<BookSummary[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.books().then(setShelf).catch(() => {}); // without the list, picking still works through the catalogue
  }, []);

  async function pick(gid: number) {
    setBusy(gid);
    setError("");
    try {
      onPicked((await catalogueApi.add(gid)).id); // also puts it on this reader's own shelf
    } catch (e) {
      setError(errorText(e, "Couldn't prepare this. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 text-center">
      <h2 className="font-serif text-3xl text-ivory">Pick your first book</h2>
      <p className="mt-2 font-serif text-lg text-ivory-3 italic">Listen to how each one begins.</p>
      <div className="mt-8 grid gap-6 sm:grid-cols-3">
        {BEST.map((b, i) => {
          const have = shelf.find((s) => sameTitle(s.title, b.title));
          return (
            <motion.div key={b.gid} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.1 }} className="flex flex-col items-center gap-3">
              <Cover title={b.title} author={b.author} className="aspect-[2/3] w-40 shadow-[0_30px_60px_-25px_rgba(0,0,0,1)]" />
              <HearIt bookId={have?.id} gid={b.gid} compact />
              <Button tone="wax" disabled={busy !== null} onClick={() => void pick(b.gid)}>
                {busy === b.gid ? "Fetching..." : "Read this one"}
              </Button>
            </motion.div>
          );
        })}
      </div>
      {error && (
        <div className="mx-auto mt-4 max-w-md">
          <ErrorLine>{error}</ErrorLine>
        </div>
      )}
    </div>
  );
}
