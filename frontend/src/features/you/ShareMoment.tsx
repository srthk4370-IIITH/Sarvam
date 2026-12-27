import { useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type TakeCard as Card } from "@/lib/api-you";
import { Button, ErrorLine, Ink } from "../kit";
import { Preview } from "./TakeCard";

/** One tap to a share card: the finished book, or a guess that came true. The quoted line is picked from pages already read. */
export function ShareMoment({ kind, label, take, bookId, position, language }: { kind: "finished" | "called_it"; label: string; take: string; bookId: string; position: number; language: string }) {
  const [card, setCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function make() {
    setBusy(true);
    setError("");
    try {
      setCard(await youApi.createCard({ kind, book_id: bookId, position, take: take.slice(0, 400), clip: false, language }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (card) return <Preview card={card} />;
  return (
    <div className="space-y-2">
      {error && <ErrorLine>{error}</ErrorLine>}
      {busy ? <Ink label="setting the card…" /> : <Button tone="wax" onClick={() => void make()}>{label}</Button>}
    </div>
  );
}
